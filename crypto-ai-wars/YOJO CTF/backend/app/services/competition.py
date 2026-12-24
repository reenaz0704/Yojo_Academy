"""Competition state: the single source of truth for timing and phase.

The stored `phase` is set by admins (start/pause/resume/end), but time-based
transitions (registration windows, auto end) are derived server-side so a
paused competition stays paused regardless of the clock.
"""
from __future__ import annotations

import datetime as dt

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import aware, utcnow
from app.models import Competition, CompetitionPhase


def get_competition(db: Session) -> Competition:
    comp = db.get(Competition, 1)
    if comp is None:
        comp = Competition(id=1)
        db.add(comp)
        try:
            db.commit()
            db.refresh(comp)
        except IntegrityError:
            # Another worker created the row first (first-boot race). Re-fetch.
            db.rollback()
            comp = db.get(Competition, 1)
    return comp


def effective_phase(comp: Competition, now: dt.datetime | None = None) -> CompetitionPhase:
    """Resolve the phase a participant should see, honoring admin overrides."""
    now = now or utcnow()
    starts_at = aware(comp.starts_at)
    ends_at = aware(comp.ends_at)
    reg_opens = aware(comp.registration_opens_at)
    reg_closes = aware(comp.registration_closes_at)
    # Admin-forced terminal/override states win over the clock.
    if comp.phase in (CompetitionPhase.paused, CompetitionPhase.ended, CompetitionPhase.results_published):
        return comp.phase
    if comp.phase == CompetitionPhase.active:
        if ends_at and now >= ends_at:
            return CompetitionPhase.ended
        return CompetitionPhase.active
    # Not yet started: derive registration window.
    if starts_at and now >= starts_at:
        return CompetitionPhase.active
    if reg_opens and now >= reg_opens:
        if reg_closes and now >= reg_closes:
            return CompetitionPhase.registration_closed
        return CompetitionPhase.registration_open
    return CompetitionPhase.upcoming


def registration_open(comp: Competition, now: dt.datetime | None = None) -> bool:
    return effective_phase(comp, now) == CompetitionPhase.registration_open


def submissions_open(comp: Competition, now: dt.datetime | None = None) -> bool:
    return effective_phase(comp, now) == CompetitionPhase.active


def missions_open(comp: Competition, now: dt.datetime | None = None) -> bool:
    """Missions, evidence and notes stay closed until the start, then remain readable."""
    return effective_phase(comp, now) in (
        CompetitionPhase.active, CompetitionPhase.paused, CompetitionPhase.ended, CompetitionPhase.results_published,
    )


def phase_reason(comp: Competition, now: dt.datetime | None = None) -> str:
    """Human message for why a submission is blocked (never leaks internals)."""
    phase = effective_phase(comp, now)
    return {
        CompetitionPhase.upcoming: "The competition has not started yet.",
        CompetitionPhase.registration_open: "Registration is open; the competition has not started.",
        CompetitionPhase.registration_closed: "Registration has closed; the competition has not started.",
        CompetitionPhase.paused: "The competition is paused.",
        CompetitionPhase.ended: "The competition has ended.",
        CompetitionPhase.results_published: "The competition has ended and results are published.",
    }.get(phase, "Submissions are not open right now.")
