"""Ending the CTF and the feedback form (owner, 29 Dec).

A player can end their own CTF early; when the organisers end it, it is over for everyone. After that the
form is compulsory. One answer per person: a team shares one login, so its answers are kept by person number.
0 is the account holder, 1 and up are the other members in the order they were registered.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import CompetitionPhase, Role, User
from app.services import competition as comp_svc

ABSENT = "I did not attend"
RATING = ("Excellent", "Good", "Average", "Poor")
# Same questions and options in frontend/app/feedback/page.tsx.
CHOICES = {
    "overall": ("How was the CTF?", RATING),
    "difficulty": ("How difficult were the missions?", ("Too easy", "Just right", "Too hard")),
    "organisation": ("How were the organisation and support?", RATING),
    "recommend": ("Would you recommend this event to a friend?", ("Yes", "Maybe", "No")),
    "workshops": ("How were the workshops?", (*RATING, ABSENT)),
    "career_cyber": ("Would you like to continue your career in cyber security?", ("Yes", "No")),
}
WORKSHOP = ("Which workshop day did you like most?", ("Day 1", "Day 2"))
TOPIC = "Which topic did you like on that day?"
TRAINER = ("Which trainer's workshop did you like most?", ("Surya Sadanala", "Sumithra Vadisala", "Pramod Kumar Sadhu"))
YOJO = ("Would you like to start your journey with Yojo Solutions?", ("Interested", "Not interested"))
OTHER_CAREER = "Which career would you like to choose?"
REMARKS = "Your remarks"


def people(user: User) -> list[dict]:
    """Everyone who plays with this login, the account holder first."""
    me = {
        "full_name": user.full_name, "registration_number": user.registration_number, "email": user.email,
        "mobile": user.mobile, "department": user.department, "year_of_study": user.year_of_study,
    }
    rows = [me, *((user.team.roster or []) if user.team else [])]
    return [{k: r.get(k) or "" for k in me} | {"college": user.college or "", "person": n} for n, r in enumerate(rows)]


def answers(user: User) -> dict[str, dict]:
    return (user.survey or {}).get("feedback") or {}


def ended_early(user: User) -> bool:
    """The player pressed "End CTF" while the competition was still running."""
    return bool((user.survey or {}).get("ended_at"))


def due(db: Session, user: User) -> str | None:
    """"time" when the CTF is over for everyone, "own" when this player ended it, None while it is not over."""
    if user.role != Role.participant:
        return None
    phase = comp_svc.effective_phase(comp_svc.get_competition(db))
    if phase in (CompetitionPhase.ended, CompetitionPhase.results_published):
        return "time"
    if phase in (CompetitionPhase.active, CompetitionPhase.paused) and ended_early(user):
        return "own"
    return None
