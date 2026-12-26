"""FastAPI dependencies for authentication and authorization.

The session token is read from an HttpOnly cookie (preferred) or an
Authorization: Bearer header (for API clients / tests). The user id is always
derived from the verified token, never from the request body — and the
token's jti must match a non-revoked, unexpired AuthSession row.
"""
from __future__ import annotations

from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import aware, get_db, utcnow
from app.models import AuthSession, Role, User
from app.security.crypto import read_session_token, verify_csrf

COOKIE_NAME = "caw_session"


def client_ip(request: Request) -> str:
    """The caller's address. Traefik replaces any X-Forwarded-For the caller sent, so the first entry is real."""
    first = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    ip = first or (request.client.host if request.client else "unknown")
    return "".join(c for c in ip if c.isalnum() or c in ".:")[:45]


def _extract_token(cookie: str | None, authorization: str) -> str | None:
    if cookie:
        return cookie
    if authorization[:7].lower() == "bearer ":
        return authorization[7:].strip()
    return None


def current_user(
    db: Session = Depends(get_db),
    caw_session: str | None = Cookie(default=None),
    authorization: str = Header(default=""),
) -> User:
    token = _extract_token(caw_session, authorization)
    parsed = read_session_token(token) if token else None
    if not parsed:
        raise HTTPException(401, "Not authenticated. Please sign in.")
    user_id, token_id = parsed
    sess = db.scalar(select(AuthSession).where(AuthSession.token_id == token_id))
    if sess is None or sess.revoked or aware(sess.expires_at) <= utcnow() or sess.user_id != user_id:
        raise HTTPException(401, "Session expired or revoked. Please sign in again.")
    user = db.get(User, user_id)
    if user is None or not user.is_active or user.is_suspended:
        raise HTTPException(403, "Account unavailable. Contact an administrator.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != Role.admin:
        raise HTTPException(403, "Administrator access required.")
    return user


def require_csrf(
    request: Request,
    caw_session: str | None = Cookie(default=None),
    x_csrf_token: str = Header(default=""),
) -> None:
    """Double-submit CSRF guard for cookie-authenticated state-changing calls.

    Bearer-token (header-auth) clients are exempt because they are not subject
    to ambient-credential CSRF. Cookie callers must present a matching token.
    """
    if not caw_session:
        return  # header-auth path; CSRF not applicable
    parsed = read_session_token(caw_session)
    if not parsed:
        raise HTTPException(401, "Invalid session.")
    _, token_id = parsed
    if not verify_csrf(token_id, x_csrf_token):
        raise HTTPException(403, "Invalid or missing CSRF token.")


def competitor_key(user: User) -> str:
    """Scoring identity: the team in team mode, else the individual."""
    if user.team_id:
        return f"t:{user.team_id}"
    return f"u:{user.id}"
