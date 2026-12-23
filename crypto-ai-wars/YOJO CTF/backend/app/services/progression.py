"""One-at-a-time challenge progression.

Published challenges form a single path (points, then admin order, then code). A competitor
can open everything they have solved plus the first challenge they have not solved yet.
Every endpoint that exposes or accepts challenge work must go through `is_unlocked`.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import aware, utcnow
from app.models import Challenge, ChallengeSolve, ChallengeStatus

LOCKED_MESSAGE = "This challenge is locked. Solve the previous challenge to unlock it."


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


def is_unlocked(db: Session, competitor_key: str, challenge: Challenge) -> bool:
    return challenge.id in unlocked_ids(ordered_visible(db), solved_ids(db, competitor_key))
