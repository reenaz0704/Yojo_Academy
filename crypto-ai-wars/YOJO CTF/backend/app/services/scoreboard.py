"""Scoreboard aggregation and deterministic ranking.

Ranking rules (spec §25), applied in order:
  1. Highest total points.
  2. Earliest timestamp at which the current total was reached (the time of
     the competitor's most recent scoring event — later = worse).
  3. Stable deterministic tiebreak by competitor_key.

Freeze: when the scoreboard is frozen, scoring events after the freeze time
are excluded from participant-facing rankings so no hidden updates leak.
"""
from __future__ import annotations

import datetime as dt
import gzip
import json
import threading
import time
from typing import NamedTuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import (
    Category,
    Challenge,
    ChallengeSolve,
    Competition,
    FirstBlood,
    ScoreEvent,
    Team,
    User,
)
from app.security.deps import competitor_key
from app.services import competition as comp_svc


def _display_names(db: Session) -> dict[str, str]:
    names: dict[str, str] = {}
    for team in db.scalars(select(Team)):
        names[f"t:{team.id}"] = team.name
    for user in db.scalars(select(User)):
        names[f"u:{user.id}"] = user.full_name
    return names


def build_scoreboard(db: Session, comp: Competition) -> list[dict]:
    freeze_at: dt.datetime | None = (
        comp.scoreboard_frozen_at if comp.scoreboard_frozen else None
    )

    # Totals + last scoring time from the ledger.
    q = select(
        ScoreEvent.competitor_key,
        func.coalesce(func.sum(ScoreEvent.points), 0).label("total"),
        func.max(ScoreEvent.created_at).label("last_at"),
    )
    if freeze_at is not None:
        q = q.where(ScoreEvent.created_at <= freeze_at)
    q = q.group_by(ScoreEvent.competitor_key)

    rows = db.execute(q).all()

    # Per-category solve counts.
    cat_slug = {c.id: c.slug for c in db.scalars(select(Category))}
    solve_q = select(
        ChallengeSolve.competitor_key, Challenge.category_id, func.count().label("n")
    ).join(Challenge, Challenge.id == ChallengeSolve.challenge_id).where(
        ChallengeSolve.forfeit == False  # noqa: E712 — forfeits are 0-point completions, not solves
    )
    if freeze_at is not None:
        solve_q = solve_q.where(ChallengeSolve.solved_at <= freeze_at)
    solve_q = solve_q.group_by(ChallengeSolve.competitor_key, Challenge.category_id)

    th: dict[str, int] = {}
    cr: dict[str, int] = {}
    total_solves: dict[str, int] = {}
    for key, cat_id, n in db.execute(solve_q).all():
        total_solves[key] = total_solves.get(key, 0) + n
        slug = cat_slug.get(cat_id, "")
        if slug == "threat-hunting":
            th[key] = th.get(key, 0) + n
        elif slug == "cryptography":
            cr[key] = cr.get(key, 0) + n

    # First-blood counts.
    fb_q = select(FirstBlood.competitor_key, func.count().label("n"))
    if freeze_at is not None:
        fb_q = fb_q.where(FirstBlood.created_at <= freeze_at)
    fb_q = fb_q.group_by(FirstBlood.competitor_key)
    fb = {key: n for key, n in db.execute(fb_q).all()}

    names = _display_names(db)
    # A suspended account takes no place on the board.
    suspended = {competitor_key(u) for u in db.scalars(select(User).where(User.is_suspended))}

    entries = []
    for key, total, last_at in rows:
        if key in suspended:
            continue
        if total <= 0 and total_solves.get(key, 0) == 0:
            continue
        entries.append(
            {
                "competitor_key": key,
                "name": names.get(key, key),
                "total": int(total),
                "last_at": last_at,
                "threat_solves": th.get(key, 0),
                "crypto_solves": cr.get(key, 0),
                "solved": total_solves.get(key, 0),
                "first_bloods": fb.get(key, 0),
            }
        )

    # Deterministic ordering.
    far_future = dt.datetime.max.replace(tzinfo=dt.timezone.utc)
    entries.sort(key=lambda e: (-e["total"], e["last_at"] or far_future, e["competitor_key"]))

    out = []
    for i, e in enumerate(entries, start=1):
        e["rank"] = i
        e["last_solve"] = e["last_at"].isoformat() if e["last_at"] else None
        e.pop("last_at", None)
        out.append(e)
    return out


class Board(NamedTuple):
    built: float  # time.monotonic()
    entries: list[dict]
    raw: bytes  # the JSON everybody receives
    gz: bytes


_lock = threading.Lock()
_latest: Board | None = None


def current_board(db: Session) -> Board:
    """Everybody sees the same board, so it is built at most once per second however many people watch.

    While one request rebuilds it, the others get the board from a moment ago instead of waiting in line.
    """
    global _latest
    seen = _latest
    age = time.monotonic() - seen.built if seen else float("inf")
    if seen and age < settings.scoreboard_cache_seconds:
        return seen
    if not _lock.acquire(blocking=age > 10):
        return seen
    try:
        if _latest and time.monotonic() - _latest.built < settings.scoreboard_cache_seconds:
            return _latest
        started = time.monotonic()
        comp = comp_svc.get_competition(db)
        entries = build_scoreboard(db, comp)
        raw = json.dumps({
            "frozen": comp.scoreboard_frozen,
            "phase": comp_svc.effective_phase(comp).value,
            "results_public": comp.results_public,
            "podium": entries[:3],
            "entries": entries,
        }).encode()
        _latest = Board(started, entries, raw, gzip.compress(raw, 5))
        return _latest
    finally:
        _lock.release()
