"""Read-only registrations feed for the Yojo Academy admin console (server to server).

The Academy server calls this with `Authorization: Bearer <ACADEMY_SYNC_SECRET>`. While the secret is not set, the
route answers 404. It never returns password hashes, sessions, flags or answers, and it cannot change anything.
"""
from __future__ import annotations

import hmac

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.database import aware, get_db
from app.models import AuthSession, Role, User
from app.services import competition as comp_svc


def require_academy(authorization: str = Header(default="")) -> None:
    secret = settings.academy_sync_secret
    if not secret:
        raise HTTPException(404, "Not Found")
    if not hmac.compare_digest(authorization.encode(), f"Bearer {secret}".encode()):
        raise HTTPException(401, "Not authenticated.")


router = APIRouter(prefix="/api/integration", tags=["integration"], dependencies=[Depends(require_academy)])


@router.get("/registrations")
def registrations(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    logins = {
        user_id: (count, last)
        for user_id, count, last in db.execute(
            select(AuthSession.user_id, func.count(), func.max(AuthSession.created_at)).group_by(AuthSession.user_id)
        )
    }
    users = db.scalars(
        select(User).options(joinedload(User.team)).where(User.role == Role.participant).order_by(User.created_at.desc())
    ).all()
    items = []
    for u in users:
        count, last = logins.get(u.id, (0, None))
        items.append({
            "id": u.id, "name": u.full_name, "email": u.email, "phone": u.mobile, "college": u.college,
            "department": u.department, "year_of_study": u.year_of_study,
            "registration_number": u.registration_number, "team": u.team.name if u.team else None,
            "team_members": (u.team.roster or []) if u.team else [],
            "suspended": u.is_suspended, "registered_at": aware(u.created_at).isoformat(),
            "sign_ins": count, "last_sign_in_at": aware(last).isoformat() if last else None,
        })
    return {"event": comp_svc.get_competition(db).name, "items": items}
