"""Flag submission and hint unlocking — the secure scoring entry points."""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core import ratelimit
from app.models import (
    Challenge,
    ChallengeStatus,
    FlagSubmission,
    Hint,
    Notification,
    User,
)
from app.schemas import SubmitFlagReq, UnlockHintReq
from app.security.crypto import verify_flag_digest
from app.security.deps import client_ip, competitor_key, current_user, require_csrf
from app.services import competition as comp_svc, progression, scoring
from app.services.events import publish

router = APIRouter(prefix="/api", tags=["submissions"])

_FLAG_RE = re.compile(rf"^{re.escape(settings.flag_format_prefix)}\{{[^}}]{{1,200}}\}}$")


@router.post("/flags/submit", dependencies=[Depends(require_csrf)])
def submit_flag(
    req: SubmitFlagReq, request: Request, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    ckey = competitor_key(user)
    rl_key = f"submit:{ckey}"
    if not ratelimit.allow(rl_key, settings.submit_max_attempts, settings.submit_window_seconds):
        raise HTTPException(429, "Too many submissions. Please slow down.")

    comp = comp_svc.get_competition(db)
    if not comp_svc.submissions_open(comp):
        raise HTTPException(403, comp_svc.phase_reason(comp))
    if settings.require_email_verification and not user.email_verified:
        raise HTTPException(403, "Please verify your email address before submitting flags.")

    ch = db.scalar(select(Challenge).where(Challenge.code == req.challenge_code.upper()))
    if ch is None or ch.status != ChallengeStatus.published:
        raise HTTPException(404, "Challenge unavailable.")
    if not progression.is_unlocked(db, ckey, ch):
        raise HTTPException(403, progression.LOCKED_MESSAGE)

    submitted = req.flag.strip()
    if not _FLAG_RE.match(submitted):
        # Record the attempt but tell the participant the format is wrong.
        db.add(FlagSubmission(competitor_key=ckey, user_id=user.id, challenge_id=ch.id, correct=False, ip=client_ip(request)))
        db.commit()
        return {
            "result": "invalid_format",
            "message": f"Flags look like {settings.flag_format_prefix}{{...}}.",
        }

    correct = any(
        verify_flag_digest(ch.code, submitted, f.digest, case_sensitive=f.case_sensitive)
        for f in ch.flags
    )
    db.add(FlagSubmission(competitor_key=ckey, user_id=user.id, challenge_id=ch.id, correct=correct, ip=client_ip(request)))
    db.commit()

    if not correct:
        return {"result": "incorrect", "message": "Incorrect flag. Keep investigating."}

    res = scoring.record_solve(db, competitor_key=ckey, user_id=user.id, challenge=ch, comp=comp)
    if res.already:
        return {"result": "already_solved", "message": "You have already solved this challenge."}

    # Broadcast public facts only (never flag contents).
    name = user.team.name if user.team else user.full_name
    announce = not comp.scoreboard_frozen  # a frozen board must not be readable from the live feed
    if announce:
        publish("solve", {"challenge": ch.code, "name": name, "points": res.points})
    if res.first_blood:
        if announce:
            publish("first_blood", {"challenge": ch.code, "name": name})
        db.add(
            Notification(
                user_id=user.id, kind="first_blood",
                title="First blood!", body=f"You drew first blood on {ch.code} — {ch.name}.",
            )
        )
    if announce:
        publish("scoreboard_dirty", {})
    db.add(
        Notification(
            user_id=user.id, kind="solve",
            title="Flag accepted", body=f"{ch.code} solved for {res.points} points.",
        )
    )
    db.commit()
    return {
        "result": "correct",
        "message": f"Correct! +{res.points} points.",
        "points": res.points,
        "first_blood": res.first_blood,
    }


@router.post("/hints/unlock", dependencies=[Depends(require_csrf)])
def unlock_hint(
    req: UnlockHintReq, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    comp = comp_svc.get_competition(db)
    if not comp.hints_enabled:
        raise HTTPException(403, "Hints are disabled for this competition.")
    if not comp_svc.submissions_open(comp):
        raise HTTPException(403, comp_svc.phase_reason(comp))

    hint = db.get(Hint, req.hint_id)
    if hint is None:
        raise HTTPException(404, "Hint not found.")
    ch = db.get(Challenge, hint.challenge_id)
    if ch is None or ch.status != ChallengeStatus.published:
        raise HTTPException(404, "Challenge unavailable.")

    ckey = competitor_key(user)
    if not progression.is_unlocked(db, ckey, ch):
        raise HTTPException(403, progression.LOCKED_MESSAGE)
    charged = scoring.unlock_hint(db, competitor_key=ckey, user_id=user.id, hint=hint)
    if charged and not comp.scoreboard_frozen:
        publish("scoreboard_dirty", {})
    return {"status": "unlocked", "charged": charged, "body": hint.body}
