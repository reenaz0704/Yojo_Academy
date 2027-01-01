"""Participant dashboard aggregate + notifications."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import (
    Challenge,
    ChallengeSolve,
    ChallengeStatus,
    FirstBlood,
    Notification,
    User,
)
from app.schemas import DbId
from app.security.deps import competitor_key, current_user, require_csrf
from app.services import competition as comp_svc
from app.services.scoring import competitor_total
from app.services.scoreboard import current_board

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    ckey = competitor_key(user)

    total_published = db.scalar(
        select(func.count()).select_from(Challenge).where(Challenge.status == ChallengeStatus.published)
    ) or 0
    solved = db.scalar(
        select(func.count()).select_from(ChallengeSolve).where(
            ChallengeSolve.competitor_key == ckey,
            ChallengeSolve.forfeit == False,  # noqa: E712 — forfeits are 0-point completions, not solves
        )
    ) or 0
    first_bloods = db.scalar(
        select(func.count()).select_from(FirstBlood).where(FirstBlood.competitor_key == ckey)
    ) or 0

    board = current_board(db).entries
    rank = next((e["rank"] for e in board if e["competitor_key"] == ckey), None)

    return {
        "competitor_key": ckey,
        "display_name": user.team.name if user.team else user.full_name,
        "mode": comp.mode.value,
        "rank": rank,
        "total_competitors": len(board),
        "score": competitor_total(db, ckey),
        "solved": solved,
        "remaining": max(0, total_published - solved),
        "total_challenges": total_published,
        "completion_pct": round(100 * solved / total_published) if total_published else 0,
        "first_bloods": first_bloods,
        "path": ((user.survey or {}).get("quiz") or {}).get("path"),
        "phase": comp_svc.effective_phase(comp).value,
    }


@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(50)
    ).all()
    return {
        "unread": sum(1 for n in rows if not n.read),
        "notifications": [
            {
                "id": n.id, "kind": n.kind, "title": n.title, "body": n.body,
                "read": n.read, "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ],
    }


@router.post("/notifications/{notif_id}/read", dependencies=[Depends(require_csrf)])
def mark_read(notif_id: DbId, db: Session = Depends(get_db), user: User = Depends(current_user)):
    n = db.get(Notification, notif_id)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "Notification not found.")
    n.read = True
    db.commit()
    return {"status": "ok"}
