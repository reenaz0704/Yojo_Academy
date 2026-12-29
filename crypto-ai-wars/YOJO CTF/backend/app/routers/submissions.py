"""Flag submission and hint unlocking — the secure scoring entry points."""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core import ratelimit
from app.models import (
    Challenge,
    ChallengeSolve,
    ChallengeStatus,
    FlagSubmission,
    Hint,
    Notification,
    User,
)
from app.schemas import SubmitFlagReq, UnlockHintReq
from app.security.crypto import verify_flag_digest
from app.security.deps import client_ip, competitor_key, current_user, require_csrf
from app.services import competition as comp_svc, feedback, progression, scoring
from app.services.events import publish

router = APIRouter(prefix="/api", tags=["submissions"])

ENDED = "You have ended your CTF, so no more answers are accepted."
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
    if progression.can_preview(user):
        raise HTTPException(403, progression.PREVIEW_MESSAGE)
    if feedback.ended_early(user):
        raise HTTPException(403, ENDED)
    if settings.require_email_verification and not user.email_verified:
        raise HTTPException(403, "Please verify your email address before submitting flags.")

    ch = db.scalar(select(Challenge).where(Challenge.code == req.challenge_code.upper()))
    if ch is None or ch.status != ChallengeStatus.published:
        raise HTTPException(404, "Challenge unavailable.")
    if not progression.is_unlocked(db, ckey, ch):
        raise HTTPException(403, progression.LOCKED_MESSAGE)

    limit = ch.max_attempts  # None = unlimited; a positive int caps format-valid guesses

    # A limited-attempt challenge is terminal: once it has a ChallengeSolve row
    # (a correct solve or a forfeit) no further guesses are accepted.
    if limit is not None:
        # One guess at a time per player, so guesses sent together cannot beat the limit.
        db.execute(select(User.id).where(User.id == user.id).with_for_update(key_share=True))
        done = db.scalar(
            select(ChallengeSolve).where(
                ChallengeSolve.competitor_key == ckey, ChallengeSolve.challenge_id == ch.id
            )
        )
        if done is not None:
            if done.forfeit:
                return {"result": "closed", "message": "This lab is closed — your attempts are used up."}
            return {"result": "already_solved", "message": "You have already solved this challenge."}
        # A guess sent at the same moment may be judged but not yet closed below.
        judged = db.scalars(
            select(FlagSubmission.correct).where(
                FlagSubmission.competitor_key == ckey, FlagSubmission.challenge_id == ch.id
            )
        ).all()
        if any(judged):
            return {"result": "already_solved", "message": "You have already solved this challenge."}
        if len(judged) >= limit:
            scoring.record_forfeit(db, competitor_key=ckey, user_id=user.id, challenge=ch)
            return {"result": "closed", "message": "This lab is closed — your attempts are used up."}

    submitted = req.flag.strip()
    if not _FLAG_RE.match(submitted):
        # A badly formatted flag is not an answer: it is not stored, so it neither
        # uses up an attempt nor opens the next challenge.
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
        if limit is None:
            following = progression.next_after(db, ch)
            return {
                "result": "incorrect",
                "message": "Incorrect. You can try this lab again" + (", or move on: the next lab is open." if following else "."),
                "next": following,
            }
        # Limited-attempt challenge: count this competitor's format-valid wrong
        # guesses (invalid-format probes are never recorded for these).
        used = db.scalar(
            select(func.count()).select_from(FlagSubmission).where(
                FlagSubmission.competitor_key == ckey,
                FlagSubmission.challenge_id == ch.id,
                FlagSubmission.correct == False,  # noqa: E712
            )
        ) or 0
        if used >= limit:
            scoring.record_forfeit(db, competitor_key=ckey, user_id=user.id, challenge=ch)
            db.add(
                Notification(
                    user_id=user.id, kind="forfeit",
                    title="Lab closed", body=f"{ch.code} was closed with no points — attempts used up.",
                )
            )
            db.commit()
            if not comp.scoreboard_frozen:
                publish("scoreboard_dirty", {})
            return {
                "result": "forfeited",
                "closed": True,
                "next": progression.next_after(db, ch),
                "message": "Incorrect. This was a single-attempt lab — it is now closed with 0 points, and the next lab is unlocked.",
            }
        remaining = limit - used
        return {
            "result": "incorrect",
            "message": f"Incorrect. {remaining} attempt{'s' if remaining != 1 else ''} left.",
            "attempts_left": remaining,
            "next": progression.next_after(db, ch),
        }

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
        "next": progression.next_after(db, ch),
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
    if progression.can_preview(user):
        raise HTTPException(403, progression.PREVIEW_MESSAGE)
    if feedback.ended_early(user):
        raise HTTPException(403, ENDED)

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
