"""Scoreboard, live event stream, and public competition status."""
from __future__ import annotations

import asyncio
import json
import threading
import time

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal, get_db, utcnow
from app.models import (
    Announcement,
    Challenge,
    ChallengeStatus,
    Competition,
    Role,
    User,
)
from app.services import competition as comp_svc
from app.services.events import publish, subscribe, unsubscribe
from app.services.scoreboard import build_scoreboard

router = APIRouter(prefix="/api", tags=["scoreboard"])


_board_lock = threading.Lock()
_board: tuple[float, bytes] = (float("-inf"), b"")  # when it was built, the JSON


@router.get("/scoreboard")
def scoreboard(db: Session = Depends(get_db)):
    """Everybody sees the same board, so it is built at most once per second however many people watch."""
    global _board
    with _board_lock:
        now = time.monotonic()
        if now - _board[0] >= settings.scoreboard_cache_seconds:
            comp = comp_svc.get_competition(db)
            board = build_scoreboard(db, comp)
            body = {
                "frozen": comp.scoreboard_frozen,
                "phase": comp_svc.effective_phase(comp).value,
                "results_public": comp.results_public,
                "podium": board[:3],
                "entries": board,
            }
            _board = (now, json.dumps(body).encode())
        return Response(_board[1], media_type="application/json")


@router.get("/competition/status")
def competition_status(db: Session = Depends(get_db)):
    comp = comp_svc.get_competition(db)
    phase = comp_svc.effective_phase(comp)
    return {
        "name": comp.name,
        "description": comp.description,
        "phase": phase.value,
        "mode": comp.mode.value,
        "max_team_size": comp.max_team_size,
        "server_time": utcnow().isoformat(),
        "timezone": settings.event_timezone,
        "registration_opens_at": comp.registration_opens_at.isoformat() if comp.registration_opens_at else None,
        "registration_closes_at": comp.registration_closes_at.isoformat() if comp.registration_closes_at else None,
        "starts_at": comp.starts_at.isoformat() if comp.starts_at else None,
        "ends_at": comp.ends_at.isoformat() if comp.ends_at else None,
        "hints_enabled": comp.hints_enabled,
        "ai_assist_enabled": comp.ai_assist_enabled,
        "scoreboard_frozen": comp.scoreboard_frozen,
        "results_public": comp.results_public,
        "flag_format": f"{settings.flag_format_prefix}{{...}}",
    }


@router.get("/competition/stats")
def competition_stats(db: Session = Depends(get_db)):
    """Accurate live counters for the projector display."""
    comp = comp_svc.get_competition(db)
    board = build_scoreboard(db, comp)
    total_participants = db.scalar(
        select(func.count()).select_from(User).where(User.role == Role.participant)
    ) or 0
    total_challenges = db.scalar(
        select(func.count()).select_from(Challenge).where(Challenge.status == ChallengeStatus.published)
    ) or 0
    total_solves = sum(e["solved"] for e in board)
    first_bloods = sum(e["first_bloods"] for e in board)
    return {
        "total_participants": int(total_participants),
        "active_participants": len(board),            # competitors with at least one score
        "total_challenges": int(total_challenges),
        "total_solves": int(total_solves),
        "first_bloods": int(first_bloods),
        "frozen": comp.scoreboard_frozen,
        "phase": comp_svc.effective_phase(comp).value,
    }


@router.get("/announcements")
def announcements(db: Session = Depends(get_db)):
    rows = db.scalars(select(Announcement).order_by(Announcement.created_at.desc())).all()
    return {
        "announcements": [
            {"id": a.id, "title": a.title, "body": a.body, "created_at": a.created_at.isoformat()}
            for a in rows
        ]
    }


@router.get("/events")
async def events(request: Request):
    """Server-Sent Events stream for live scoreboard + notifications."""
    q = await subscribe()

    async def gen():
        try:
            yield "retry: 3000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield payload
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"  # comment frame keeps the connection warm
        finally:
            unsubscribe(q)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
