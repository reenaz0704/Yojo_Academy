"""The Offensive / Defensive / GRC quiz that opens after registration. One result per account (a team shares one)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import CompetitionPhase, Role, User
from app.schemas import PathQuizReq
from app.security.deps import current_user, require_csrf
from app.services import competition as comp_svc
from app.services import path_quiz

router = APIRouter(prefix="/api/path-quiz", tags=["path-quiz"])


@router.get("")
def get_quiz(db: Session = Depends(get_db), user: User = Depends(current_user)):
    result = (user.survey or {}).get("quiz")
    # While the competition runs the quiz stays away: it must not cost a player time.
    running = comp_svc.effective_phase(comp_svc.get_competition(db)) in (CompetitionPhase.active, CompetitionPhase.paused)
    required = user.role == Role.participant and not result and not running
    return {"required": required, "result": result, "questions": path_quiz.public_questions() if required else []}


@router.post("", dependencies=[Depends(require_csrf)])
def submit_quiz(req: PathQuizReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if user.role != Role.participant:
        raise HTTPException(403, "This quiz is for participants.")
    if done := (user.survey or {}).get("quiz"):  # sent twice, or already answered on another device
        return done
    if len(req.answers) != len(path_quiz.QUESTIONS) or any(
        not 0 <= a < len(options) for a, (_, options) in zip(req.answers, path_quiz.QUESTIONS)
    ):
        raise HTTPException(422, "Please answer every question.")
    result = path_quiz.score(req.answers)
    user.survey = {**(user.survey or {}), "quiz": result}
    db.commit()
    return result
