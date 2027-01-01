"""One-at-a-time challenge progression.

Published challenges form a single path (points, then admin order, then code). A competitor
can open everything they have finished plus the first challenge they have not. Only a correct
answer opens the next one (owner, 29 Dec); a wrong answer can be tried again.
Every endpoint that exposes or accepts challenge work must go through `is_unlocked`.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import aware, utcnow
from app.models import Challenge, ChallengeSolve, ChallengeStatus, Role, User

PREVIEW_MESSAGE = "This account can only look at the challenges. It cannot submit answers or open hints."
LOCKED_MESSAGE = "This challenge is locked. Solve the previous challenge to open it."


def can_preview(user: User) -> bool:
    """An organiser who may read every challenge at any time, also before the start (owner, 29 Dec).

    Given to one admin account at a time, on the server: users.survey["preview"] = true. It never scores.
    """
    return user.role == Role.admin and (user.survey or {}).get("preview") is True


def ordered_visible(db: Session) -> list[Challenge]:
    now = utcnow()
    rows = db.scalars(select(Challenge).where(Challenge.status == ChallengeStatus.published)).all()
    live = [c for c in rows if not (c.release_at and aware(c.release_at) > now)]
    return sorted(live, key=lambda c: (c.points, c.order, c.code))


def solved_ids(db: Session, competitor_key: str) -> set[int]:
    return set(
        db.scalars(select(ChallengeSolve.challenge_id).where(ChallengeSolve.competitor_key == competitor_key))
    )


def unlocked_ids(path: list[Challenge], solved: set[int]) -> set[int]:
    """Solved challenges plus the first unsolved one on the path."""
    current = next((c.id for c in path if c.id not in solved), None)
    return solved | ({current} if current is not None else set())


def next_after(db: Session, challenge: Challenge) -> dict | None:
    """The challenge that follows this one on the path, for the link shown after a correct answer."""
    path = ordered_visible(db)
    i = next((n for n, c in enumerate(path) if c.id == challenge.id), None)
    if i is None or i + 1 >= len(path):
        return None
    return {"code": path[i + 1].code, "name": path[i + 1].name}


def is_unlocked(db: Session, competitor_key: str, challenge: Challenge) -> bool:
    return challenge.id in unlocked_ids(ordered_visible(db), solved_ids(db, competitor_key))
