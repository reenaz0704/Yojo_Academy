"""The Offensive / Defensive / GRC quiz page. One result per account (a team shares one)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import Role, User
from app.schemas import PathQuizReq
from app.security.deps import current_user, require_csrf
from app.services import path_quiz

router = APIRouter(prefix="/api/path-quiz", tags=["path-quiz"])


@router.get("")
def get_quiz(user: User = Depends(current_user)):
    result = (user.survey or {}).get("quiz")
    questions = []
    if user.role == Role.participant and not result:
        questions = [
            {"scenario": scenario, "options": [text for text, _ in options]}
            for scenario, options in path_quiz.quiz_for(user.id)
        ]
    return {"result": result, "questions": questions}


@router.post("", dependencies=[Depends(require_csrf)])
def submit_quiz(req: PathQuizReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if user.role != Role.participant:
        raise HTTPException(403, "This quiz is for participants.")
    if done := (user.survey or {}).get("quiz"):  # sent twice, or already answered on another device
        return done
    if len(req.answers) != path_quiz.QUIZ_LENGTH or any(a not in (0, 1, 2) for a in req.answers):
        raise HTTPException(422, "Please answer every question.")
    result = path_quiz.score(user.id, req.answers)
    db.refresh(user, with_for_update=True)  # the feedback form writes to the same column
    user.survey = {**(user.survey or {}), "quiz": result}
    db.commit()
    return result
