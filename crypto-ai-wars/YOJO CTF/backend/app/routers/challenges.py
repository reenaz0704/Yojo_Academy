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
    ChallengeStatus,
    Competition,
    FirstBlood,
    HintUsage,
    InvestigationNote,
    User,
)
from app.schemas import NotesReq
from app.security.deps import competitor_key, current_user, require_csrf
from app.services import competition as comp_svc

router = APIRouter(prefix="/api/challenges", tags=["challenges"])


def _visible(db: Session, comp: Competition) -> list[Challenge]:
    rows = db.scalars(
        select(Challenge).where(Challenge.status == ChallengeStatus.published)
    ).all()
    from app.core.database import utcnow

    now = utcnow()
    return [c for c in rows if not (c.release_at and c.release_at > now)]


def _solve_counts(db: Session) -> dict[int, int]:
    rows = db.execute(
        select(ChallengeSolve.challenge_id, func.count()).group_by(ChallengeSolve.challenge_id)
    ).all()
    return {cid: n for cid, n in rows}


def _card(ch: Challenge, *, solved: bool, solves: int, first_blood_key: str | None) -> dict:
    return {
        "code": ch.code,
        "name": ch.name,
        "category": ch.category.slug,
        "category_name": ch.category.name,
        "secondary_category": ch.secondary_category.slug if ch.secondary_category else None,
        "difficulty": ch.difficulty.value,
        "points": ch.points,
        "short_description": (ch.description or "")[:180],
        "solve_count": solves,
        "solved": solved,
        "workspace": ch.workspace,
        "first_blood": bool(first_blood_key),
    }


@router.get("")
def list_challenges(db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    ckey = competitor_key(user)
    solves = _solve_counts(db)
    my_solved = {
        s.challenge_id for s in db.scalars(select(ChallengeSolve).where(ChallengeSolve.competitor_key == ckey))
    }
    fb = {f.challenge_id: f.competitor_key for f in db.scalars(select(FirstBlood))}

    out = []
    for ch in sorted(_visible(db, comp), key=lambda c: (c.points, c.order, c.code)):
        out.append(
            _card(
                ch,
                solved=ch.id in my_solved,
                solves=solves.get(ch.id, 0),
                first_blood_key=fb.get(ch.id),
            )
        )
    return {"challenges": out, "flag_format": f"{settings.flag_format_prefix}{{...}}"}


@router.get("/{code}")
def challenge_detail(code: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    ch = db.scalar(select(Challenge).where(Challenge.code == code.upper()))
    if ch is None or ch not in _visible(db, comp):
        raise HTTPException(404, "Challenge not found.")

    ckey = competitor_key(user)
    solved = db.scalar(
        select(ChallengeSolve).where(
            ChallengeSolve.competitor_key == ckey, ChallengeSolve.challenge_id == ch.id
        )
    ) is not None
    owned_hints = {
        hu.hint_id
        for hu in db.scalars(select(HintUsage).where(HintUsage.competitor_key == ckey))
    }
    note = db.scalar(
        select(InvestigationNote).where(
            InvestigationNote.competitor_key == ckey, InvestigationNote.challenge_id == ch.id
        )
    )
    solves = _solve_counts(db).get(ch.id, 0)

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
        "submissions_open": comp_svc.submissions_open(comp),
    }


@router.get("/{code}/evidence/{attachment_id}")
def download_evidence(
    code: str, attachment_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    comp = comp_svc.get_competition(db)
    ch = db.scalar(select(Challenge).where(Challenge.code == code.upper()))
    if ch is None or ch not in _visible(db, comp):
        raise HTTPException(404, "Challenge not found.")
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
    comp = comp_svc.get_competition(db)
    ch = db.scalar(select(Challenge).where(Challenge.code == req.challenge_code.upper()))
    if ch is None or ch not in _visible(db, comp):
        raise HTTPException(404, "Challenge not found.")
    ckey = competitor_key(user)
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
