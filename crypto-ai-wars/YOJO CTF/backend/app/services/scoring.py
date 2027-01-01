"""Transaction-safe scoring built on the append-only ScoreEvent ledger.

Correctness guarantees:
  * One solve per (competitor, challenge): enforced by uq_solve. A concurrent
    duplicate correct submission hits the unique constraint and is treated as
    "already solved" — no second score event is written.
  * First blood per challenge: enforced by uq_first_blood_challenge, so a tie
    at the storage layer resolves to exactly one winner.
  * Totals are always SUM(score_events.points) for the competitor, so hint
    penalties and admin adjustments reconcile from the same ledger.
"""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.models import (  # noqa: F401
    Challenge,
    ChallengeSolve,
    Competition,
    FirstBlood,
    Hint,
    HintUsage,
    ScoreEvent,
    ScoreEventKind,
)


class SolveResult:
    def __init__(self, *, solved: bool, already: bool, points: int, first_blood: bool):
        self.solved = solved
        self.already = already
        self.points = points
        self.first_blood = first_blood


def competitor_total(db: Session, competitor_key: str) -> int:
    return int(
        db.scalar(
            select(func.coalesce(func.sum(ScoreEvent.points), 0)).where(
                ScoreEvent.competitor_key == competitor_key
            )
        )
        or 0
    )


def hint_penalty_total(db: Session, competitor_key: str, challenge_id: int) -> int:
    """Sum of hint costs already charged to this competitor for a challenge."""
    rows = db.execute(
        select(Hint.cost)
        .join(HintUsage, HintUsage.hint_id == Hint.id)
        .where(HintUsage.competitor_key == competitor_key, Hint.challenge_id == challenge_id)
    ).scalars().all()
    return sum(rows)


def record_solve(
    db: Session,
    *,
    competitor_key: str,
    user_id: int,
    challenge: Challenge,
    comp: Competition,
) -> SolveResult:
    """Atomically record a solve + its score events. Idempotent per competitor.

    The solve awards the challenge's FULL points. Hint costs are charged
    separately as negative ledger events at unlock time, so the competitor's
    total reconciles entirely from the ScoreEvent ledger with no double count.
    """
    # Phase 1 — record the solve + its score event atomically. The uq_solve
    # constraint makes a duplicate correct submission a no-op ("already solved").
    db.add(ChallengeSolve(
        competitor_key=competitor_key, user_id=user_id, challenge_id=challenge.id, solved_at=utcnow()
    ))
    db.add(ScoreEvent(
        competitor_key=competitor_key, kind=ScoreEventKind.solve, points=challenge.points,
        challenge_id=challenge.id, note=f"Solved {challenge.code}",
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return SolveResult(solved=True, already=True, points=0, first_blood=False)

    # Phase 2 — claim first blood independently. uq_first_blood_challenge makes
    # this race-safe: exactly one competitor wins; the solve above already stands.
    first_blood = False
    db.add(FirstBlood(challenge_id=challenge.id, competitor_key=competitor_key, user_id=user_id))
    try:
        db.commit()
        first_blood = True
        if comp.first_blood_bonus > 0:
            db.add(ScoreEvent(
                competitor_key=competitor_key, kind=ScoreEventKind.first_blood_bonus,
                points=comp.first_blood_bonus, challenge_id=challenge.id,
                note=f"First blood {challenge.code}",
            ))
            db.commit()
    except IntegrityError:
        db.rollback()  # another competitor drew first blood; solve is unaffected

    return SolveResult(solved=True, already=False, points=challenge.points, first_blood=first_blood)


def record_forfeit(
    db: Session, *, competitor_key: str, user_id: int, challenge: Challenge
) -> bool:
    """Close a limited-attempt challenge WITHOUT awarding points.

    Writes a ChallengeSolve row flagged forfeit=True — so progression treats the
    challenge as completed and unlocks the next one — but adds NO ScoreEvent and
    never claims first blood. Idempotent per (competitor, challenge): the uq_solve
    constraint makes a duplicate a no-op. Returns True if newly recorded.
    """
    db.add(ChallengeSolve(
        competitor_key=competitor_key, user_id=user_id, challenge_id=challenge.id,
        solved_at=utcnow(), forfeit=True,
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # already completed (solved or forfeited) — leave it as is
        return False
    return True


def unlock_hint(db: Session, *, competitor_key: str, user_id: int, hint: Hint) -> int:
    """Charge a hint once. Returns the cost actually charged (0 if already owned).
    The cumulative hint penalty for a challenge is capped at the challenge's
    points so hint usage can never drive that challenge's score negative."""
    db.add(HintUsage(competitor_key=competitor_key, hint_id=hint.id, user_id=user_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return 0  # already unlocked — do not double-charge

    charge = 0
    if hint.cost > 0:
        challenge = db.get(Challenge, hint.challenge_id)
        already = hint_penalty_total(db, competitor_key, hint.challenge_id)
        # `already` includes this hint's cost (the usage row is committed); the
        # remaining headroom is points - (penalties excluding this hint).
        prior = already - hint.cost
        headroom = max(0, (challenge.points if challenge else hint.cost) - prior)
        charge = min(hint.cost, headroom)
        if charge > 0:
            db.add(ScoreEvent(
                competitor_key=competitor_key, kind=ScoreEventKind.hint_penalty,
                points=-charge, challenge_id=hint.challenge_id,
                note=f"Hint on challenge {hint.challenge_id}",
            ))
            db.commit()
    return charge
