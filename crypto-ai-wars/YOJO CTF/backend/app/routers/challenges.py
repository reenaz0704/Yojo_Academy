"""Challenge arena: listing, detail workspace, evidence, notes.

Flags, flag digests, and private solution material are NEVER included in any
response. Evidence is served only through an authenticated, path-traversal-safe
route that validates the attachment belongs to a published challenge.
"""
from __future__ import annotations

import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models import (
    Challenge,
    ChallengeSolve,
    Competition,
    FirstBlood,
    FlagSubmission,
    HintUsage,
    InvestigationNote,
    User,
)
from app.schemas import NotesReq
from app.security.deps import competitor_key, current_user, require_csrf
from app.services import competition as comp_svc, feedback, progression

router = APIRouter(prefix="/api/challenges", tags=["challenges"])


def _open_challenge(db: Session, code: str, user: User) -> Challenge:
    """The published challenge, or 404 if it is not visible and 403 if it is still locked or the event has not started."""
    comp = comp_svc.get_competition(db)
    preview = progression.can_preview(user)
    if not preview and not comp_svc.missions_open(comp):
        raise HTTPException(403, comp_svc.phase_reason(comp))
    path = progression.ordered_visible(db)
    ch = next((c for c in path if c.code == code.upper()), None)
    if ch is None:
        raise HTTPException(404, "Challenge not found.")
    if not preview and ch.id not in progression.unlocked_ids(path, progression.answered_ids(db, competitor_key(user))):
        raise HTTPException(403, progression.LOCKED_MESSAGE)
    return ch


def _solve_counts(db: Session, comp: Competition) -> dict[int, int]:
    # Forfeits (limited-attempt labs closed at 0 points) are completions but NOT
    # solves — they never count toward a challenge's public solve tally.
    q = (
        select(ChallengeSolve.challenge_id, func.count())
        .where(ChallengeSolve.forfeit == False)  # noqa: E712
        .group_by(ChallengeSolve.challenge_id)
    )
    if comp.scoreboard_frozen and comp.scoreboard_frozen_at:
        q = q.where(ChallengeSolve.solved_at <= comp.scoreboard_frozen_at)
    rows = db.execute(q).all()
    return {cid: n for cid, n in rows}


def _awarded_ids(db: Session, ckey: str) -> set[int]:
    """Challenge ids this competitor actually SOLVED (forfeits excluded)."""
    return set(
        db.scalars(
            select(ChallengeSolve.challenge_id).where(
                ChallengeSolve.competitor_key == ckey,
                ChallengeSolve.forfeit == False,  # noqa: E712
            )
        )
    )


def _card(ch: Challenge, *, step: int, locked: bool, solved: bool, closed: bool, solves: int, first_blood_key: str | None) -> dict:
    return {
        "code": ch.code,
        "name": ch.name,
        "category": ch.category.slug,
        "category_name": ch.category.name,
        "secondary_category": ch.secondary_category.slug if ch.secondary_category else None,
        "difficulty": ch.difficulty.value,
        "points": ch.points,
        "step": step,
        "locked": locked,
        # A locked mission shows its name and value only, never its briefing.
        "short_description": "" if locked else (ch.description or "")[:180],
        "solve_count": solves,
        "solved": solved,
        # Completed without a correct flag (a single-attempt lab that was used up).
        "closed": closed and not solved,
        "workspace": ch.workspace,
        "first_blood": bool(first_blood_key),
    }


def _hidden_card(step: int) -> dict:
    """Before the start nobody can prepare: the real name, code, topic and value never leave the server."""
    return {
        "code": f"MISSION-{step:02d}",
        "name": f"Mission {step}",
        "category": "",
        "category_name": "",
        "secondary_category": None,
        "difficulty": "",
        "points": 0,
        "step": step,
        "locked": True,
        "short_description": "",
        "solve_count": 0,
        "solved": False,
        "closed": False,
        "workspace": "",
        "first_blood": False,
    }


@router.get("")
def list_challenges(db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    started = comp_svc.missions_open(comp)
    preview = progression.can_preview(user)
    if not started and not preview:
        count = len(progression.ordered_visible(db))
        return {
            "challenges": [_hidden_card(step) for step in range(1, count + 1)],
            "started": False,
            "flag_format": f"{settings.flag_format_prefix}{{...}}",
        }
    solves = _solve_counts(db, comp)
    ckey = competitor_key(user)
    my_completed = progression.solved_ids(db, ckey)  # solved OR forfeited → drives the "closed" badge
    my_awarded = _awarded_ids(db, ckey)              # correct solves only → drives the badge
    path = progression.ordered_visible(db)
    unlocked = progression.unlocked_ids(path, progression.answered_ids(db, ckey))
    fb_q = select(FirstBlood)
    if comp.scoreboard_frozen and comp.scoreboard_frozen_at:
        fb_q = fb_q.where(FirstBlood.created_at <= comp.scoreboard_frozen_at)
    fb = {f.challenge_id: f.competitor_key for f in db.scalars(fb_q)}

    out = []
    for step, ch in enumerate(path, start=1):
        out.append(
            _card(
                ch,
                step=step,
                locked=not preview and ch.id not in unlocked,
                solved=ch.id in my_awarded,
                closed=ch.id in my_completed,
                solves=solves.get(ch.id, 0),
                first_blood_key=fb.get(ch.id),
            )
        )
    return {"challenges": out, "started": True, "preview": preview, "flag_format": f"{settings.flag_format_prefix}{{...}}"}


@router.get("/{code}")
def challenge_detail(code: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    ckey = competitor_key(user)
    ch = _open_challenge(db, code, user)
    solve_row = db.scalar(
        select(ChallengeSolve).where(
            ChallengeSolve.competitor_key == ckey, ChallengeSolve.challenge_id == ch.id
        )
    )
    solved = solve_row is not None and not solve_row.forfeit
    forfeited = solve_row is not None and solve_row.forfeit
    attempts_used = db.scalar(
        select(func.count()).select_from(FlagSubmission).where(
            FlagSubmission.competitor_key == ckey,
            FlagSubmission.challenge_id == ch.id,
            FlagSubmission.correct == False,  # noqa: E712
        )
    ) or 0
    owned_hints = {
        hu.hint_id
        for hu in db.scalars(select(HintUsage).where(HintUsage.competitor_key == ckey))
    }
    note = db.scalar(
        select(InvestigationNote).where(
            InvestigationNote.competitor_key == ckey, InvestigationNote.challenge_id == ch.id
        )
    )
    solves = _solve_counts(db, comp).get(ch.id, 0)

    return {
        "code": ch.code,
        "name": ch.name,
        "category": ch.category.slug,
        "category_name": ch.category.name,
        "secondary_category": ch.secondary_category.slug if ch.secondary_category else None,
        "difficulty": ch.difficulty.value,
        "points": ch.points,
        "description": ch.description,
        "objective": ch.objective,
        "workspace": ch.workspace,
        "flag_format": ch.flag_format,
        "solve_count": solves,
        "solved": solved,
        # Single/limited-attempt state for the lab UI.
        "max_attempts": ch.max_attempts,
        "single_attempt": ch.max_attempts == 1,
        "attempts_used": attempts_used,
        "attempts_left": (max(0, ch.max_attempts - attempts_used) if ch.max_attempts is not None else None),
        "forfeited": forfeited,
        "closed": solved or forfeited,
        "attachments": [
            {
                "id": a.id,
                "filename": a.filename,
                "size_bytes": a.size_bytes,
                "sha256": a.sha256,
            }
            for a in ch.attachments
        ],
        "hints": [
            {
                "id": h.id,
                "order": h.order,
                "cost": h.cost,
                "unlocked": h.id in owned_hints,
                "body": h.body if h.id in owned_hints else None,
            }
            for h in ch.hints
        ],
        "hints_enabled": comp.hints_enabled,
        "notes": note.body if note else "",
        "submissions_open": comp_svc.submissions_open(comp) and not feedback.ended_early(user) and not progression.can_preview(user),
    }


@router.get("/{code}/evidence/{attachment_id}")
def download_evidence(
    code: str, attachment_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    ch = _open_challenge(db, code, user)
    att = next((a for a in ch.attachments if a.id == attachment_id), None)
    if att is None:
        raise HTTPException(404, "Attachment not found.")

    # Path-traversal-safe resolution: the stored path must resolve inside
    # EVIDENCE_DIR and the file must exist.
    base = Path(settings.evidence_dir).resolve()
    target = (base / att.storage_path).resolve()
    if base not in target.parents and target != base:
        raise HTTPException(403, "Invalid evidence path.")
    if not target.is_file():
        raise HTTPException(404, "Evidence file is unavailable.")

    return FileResponse(
        str(target),
        filename=att.filename,
        media_type="application/octet-stream",
    )


@router.post("/notes", dependencies=[Depends(require_csrf)])
def save_notes(req: NotesReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    ckey = competitor_key(user)
    ch = _open_challenge(db, req.challenge_code, user)
    note = db.scalar(
        select(InvestigationNote).where(
            InvestigationNote.competitor_key == ckey, InvestigationNote.challenge_id == ch.id
        )
    )
    if note is None:
        note = InvestigationNote(competitor_key=ckey, challenge_id=ch.id, body=req.body)
        db.add(note)
    else:
        note.body = req.body
    db.commit()
    return {"status": "saved"}
