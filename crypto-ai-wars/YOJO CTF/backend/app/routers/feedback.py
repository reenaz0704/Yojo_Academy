"""End CTF button, the feedback form after it, and the participation certificates."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db, utcnow
from app.models import AuditLog, Role, User
from app.schemas import FeedbackReq
from app.security.deps import competitor_key, current_user, require_csrf
from app.services import competition as comp_svc, feedback as fb, progression

router = APIRouter(prefix="/api", tags=["feedback"])


@router.get("/feedback")
def get_feedback(db: Session = Depends(get_db), user: User = Depends(current_user)):
    done = fb.answers(user)
    path = {c.id for c in progression.ordered_visible(db)}
    return {
        "due": fb.due(db, user),
        "can_end": user.role == Role.participant and comp_svc.missions_open(comp_svc.get_competition(db)),
        "unanswered": len(path - progression.answered_ids(db, competitor_key(user))),
        "people": [p | {
            "done": str(p["person"]) in done,
            "team": user.team.name if user.team else "",
            # Only with the feedback sent: the page draws a certificate for everyone who has a number.
            "certificate": f"CAW26-{user.id:04d}-{p['person'] + 1:02d}" if str(p["person"]) in done else "",
        } for p in fb.people(user)],
    }


@router.get("/feedback/due")
def feedback_due(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """The small check that open pages repeat: is it over for this player, with a form still missing?"""
    done = fb.answers(user)
    return {"due": fb.due(db, user) if len(done) < len(fb.people(user)) else None, "begun": bool(done)}


@router.post("/feedback/end", dependencies=[Depends(require_csrf)])
def end_ctf(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """The player ends the CTF. When the organisers ended it there is nothing to store: a Resume must reopen it."""
    if user.role != Role.participant:
        raise HTTPException(403, "Only participants can end their CTF.")
    if not comp_svc.missions_open(comp_svc.get_competition(db)):
        raise HTTPException(403, "The competition has not started yet.")
    if not fb.due(db, user):
        db.refresh(user, with_for_update=True)
        user.survey = {**(user.survey or {}), "ended_at": utcnow().isoformat()}
        db.add(AuditLog(actor_id=user.id, action="player.end", target=user.email, detail=""))
        db.commit()
    return {"status": "ended"}


@router.post("/feedback", dependencies=[Depends(require_csrf)])
def submit_feedback(req: FeedbackReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not fb.due(db, user):
        raise HTTPException(403, "The feedback form opens after you end the CTF.")
    if not 0 <= req.person < len(fb.people(user)):
        raise HTTPException(422, "Please choose your name.")
    out = {key: _choice(getattr(req, key), *question) for key, question in fb.CHOICES.items()}
    attended = out["workshops"] != fb.ABSENT
    cyber = out["career_cyber"] == "Yes"
    out["workshop"] = _choice(req.workshop, *fb.WORKSHOP) if attended else ""
    out["topic"] = _text(req.topic, fb.TOPIC) if attended else ""
    out["trainer"] = _choice(req.trainer, *fb.TRAINER) if attended else ""
    out["yojo_interest"] = _choice(req.yojo_interest, *fb.YOJO) if cyber else ""
    out["career_path"] = "" if cyber else _text(req.career_path, fb.OTHER_CAREER)
    out["remarks"] = _text(req.remarks, fb.REMARKS)
    out["at"] = utcnow().isoformat()
    # Team members can send theirs at the same moment from different devices: lock the row, then add to it.
    db.refresh(user, with_for_update=True)
    done = fb.answers(user)
    key = str(req.person)
    if key not in done:  # the first answer is kept
        user.survey = {**(user.survey or {}), "feedback": {**done, key: out}}
    db.commit()
    return {"status": "saved"}


def _choice(value: str, question: str, options: tuple[str, ...]) -> str:
    if value not in options:
        raise HTTPException(422, f"Please answer: {question}")
    return value


def _text(value: str, question: str) -> str:
    value = value.strip()
    if not value:
        raise HTTPException(422, f"Please answer: {question}")
    return value
