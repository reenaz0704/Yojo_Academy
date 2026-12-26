"""Team creation, joining, and membership."""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import CompetitionMode, Team, User
from app.schemas import CreateTeamReq, JoinTeamReq
from app.security.deps import current_user, require_csrf
from app.services import competition as comp_svc

router = APIRouter(prefix="/api/teams", tags=["teams"])


def _team_out(team: Team) -> dict:
    return {
        "id": team.id,
        "name": team.name,
        "invite_code": team.invite_code,
        "locked": team.locked,
        "captain_id": team.captain_id,
        "members": [{"id": m.id, "full_name": m.full_name} for m in team.members],
    }


@router.get("/mine")
def my_team(db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not user.team:
        return {"team": None}
    return {"team": _team_out(user.team)}


@router.post("/create", dependencies=[Depends(require_csrf)])
def create_team(req: CreateTeamReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    if comp.mode != CompetitionMode.team:
        raise HTTPException(400, "This is an individual competition; teams are disabled.")
    if user.team_id:
        raise HTTPException(400, "You are already in a team. Leave it first.")

    name = req.name.strip()
    if db.scalar(select(Team).where(func.lower(Team.name) == name.lower())):
        raise HTTPException(409, "A team with this name already exists.")

    team = Team(name=name, invite_code=secrets.token_hex(4).upper(), captain_id=user.id)
    db.add(team)
    db.flush()
    user.team_id = team.id
    db.commit()
    db.refresh(team)
    return {"team": _team_out(team)}


@router.post("/join", dependencies=[Depends(require_csrf)])
def join_team(req: JoinTeamReq, db: Session = Depends(get_db), user: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    if comp.mode != CompetitionMode.team:
        raise HTTPException(400, "This is an individual competition; teams are disabled.")
    if user.team_id:
        raise HTTPException(400, "You are already in a team. Leave it first.")

    team = db.scalar(select(Team).where(Team.invite_code == req.invite_code.strip().upper()))
    if not team:
        raise HTTPException(404, "No team found for that invite code.")
    if team.locked:
        raise HTTPException(403, "This team is locked for the competition.")
    if len(team.members) >= comp.max_team_size:
        raise HTTPException(403, f"This team is full (max {comp.max_team_size}).")

    user.team_id = team.id
    db.commit()
    db.refresh(team)
    return {"team": _team_out(team)}


@router.post("/leave", dependencies=[Depends(require_csrf)])
def leave_team(db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not user.team_id:
        raise HTTPException(400, "You are not in a team.")
    if user.team and user.team.locked:
        raise HTTPException(403, "Team membership is locked for the competition.")
    user.team_id = None
    db.commit()
    return {"status": "left"}
