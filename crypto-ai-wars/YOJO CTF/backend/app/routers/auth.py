"""Authentication: register, login, logout, session identity."""
from __future__ import annotations

import datetime as dt
import logging

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db, utcnow
from app.core import ratelimit
from app.models import AuditLog, AuthSession, Role, User
from app.schemas import (
    ForgotPasswordReq,
    LoginReq,
    RegisterReq,
    ResendVerificationReq,
    ResetPasswordReq,
    UserOut,
    VerifyEmailReq,
)
from app.security.crypto import (
    csrf_token,
    hash_password,
    make_purpose_token,
    make_session_token,
    new_token_id,
    read_purpose_token,
    verify_nobody,
    verify_password,
)
from app.security.deps import COOKIE_NAME, client_ip as _client_ip, current_user
from app.services import competition as comp_svc
from app.services.mailer import send_email

VERIFY_PURPOSE = "verify-email"
RESET_PURPOSE = "password-reset"

router = APIRouter(prefix="/api/auth", tags=["auth"])


log = logging.getLogger("caw.security")


def _email_link_allowed(kind: str, email: str, request: Request) -> bool:
    """Few emails per mailbox, and a cap per address that still fits a college on one connection."""
    return ratelimit.allow(f"{kind}:{_client_ip(request)}", settings.email_link_max_per_ip, 3600) and ratelimit.allow(
        f"{kind}:{email.lower().strip()}", settings.email_link_max_per_email, 3600
    )


def _issue_session(db: Session, response: Response, user: User) -> str:
    token_id = new_token_id()
    token, exp = make_session_token(user.id, token_id)
    db.add(
        AuthSession(
            user_id=user.id,
            token_id=token_id,
            expires_at=dt.datetime.fromtimestamp(exp, tz=dt.timezone.utc),
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=settings.session_ttl_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    # CSRF token is readable by JS (double-submit pattern) — not HttpOnly.
    response.set_cookie(
        "caw_csrf",
        csrf_token(token_id),
        max_age=settings.session_ttl_hours * 3600,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return token


def _send_verification(user: User) -> None:
    token = make_purpose_token(user.id, VERIFY_PURPOSE, user.email, settings.verify_token_ttl_hours * 3600)
    link = f"{settings.app_base_url}/verify-email?token={token}"
    send_email(
        user.email, "Verify your Crypto AI Wars account",
        f"Welcome to Crypto AI Wars.\n\nConfirm your email:\n{link}\n\n"
        f"This link expires in {settings.verify_token_ttl_hours} hours.",
    )


def password_problem(pw: str) -> str | None:
    """Same rule as frontend/lib/password.ts: 10+ characters with a capital, a small letter, a number and a symbol."""
    rules = (
        ("10 characters or more", len(pw) >= 10),
        ("a capital letter", any("A" <= c <= "Z" for c in pw)),
        ("a small letter", any("a" <= c <= "z" for c in pw)),
        ("a number", any("0" <= c <= "9" for c in pw)),
        ("a symbol like ! @ #", any(not c.isspace() and not (c.isascii() and c.isalnum()) for c in pw)),
    )
    missing = [label for label, ok in rules if not ok]
    return f"Password still needs: {', '.join(missing)}." if missing else None


def _send_reset(user: User) -> None:
    # Binding to the current pw_hash invalidates the token once the password changes.
    token = make_purpose_token(user.id, RESET_PURPOSE, user.pw_hash, settings.reset_token_ttl_minutes * 60)
    link = f"{settings.app_base_url}/reset-password?token={token}"
    send_email(
        user.email, "Reset your Crypto AI Wars password",
        f"A password reset was requested for your account.\n\nReset it here:\n{link}\n\n"
        f"This link expires in {settings.reset_token_ttl_minutes} minutes. "
        f"If you did not request this, ignore this email.",
    )


def _user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role.value,
        email_verified=user.email_verified,
        team_id=user.team_id,
        team_name=user.team.name if user.team else None,
    )


@router.post("/register", response_model=UserOut)
def register(req: RegisterReq, request: Request, response: Response, db: Session = Depends(get_db)):
    if not ratelimit.allow(f"register:{_client_ip(request)}", settings.register_max_per_ip, 3600):
        raise HTTPException(429, "Too many registration attempts. Try again later.")

    details = {
        "Full name": req.full_name,
        "Mobile": req.mobile,
        "College": req.college,
        "Department": req.department,
        "Year of study": req.year_of_study,
        "College registration number": req.registration_number,
    }
    for label, value in details.items():
        if not (value or "").strip():
            raise HTTPException(422, f"Please fill in: {label}.")
    mobile = req.mobile.strip()
    if not (mobile.isascii() and mobile.isdigit() and len(mobile) == 10):
        raise HTTPException(422, "Mobile number must be exactly 10 digits.")

    if problem := password_problem(req.password):
        raise HTTPException(422, problem)

    comp = comp_svc.get_competition(db)
    # Registration is allowed while the window is open OR before any window is
    # configured (dev/setup). Once the competition is active/ended, it closes.
    phase = comp_svc.effective_phase(comp)
    from app.models import CompetitionPhase

    if phase in (CompetitionPhase.active, CompetitionPhase.ended, CompetitionPhase.results_published):
        raise HTTPException(403, "Registration is closed.")
    if comp.registration_opens_at and phase == CompetitionPhase.registration_closed:
        raise HTTPException(403, "Registration has closed.")

    email = req.email.lower().strip()
    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing:
        raise HTTPException(409, "An account with this email already exists.")

    user = User(
        email=email,
        full_name=req.full_name.strip(),
        pw_hash=hash_password(req.password),
        role=Role.participant,
        email_verified=False,
        mobile=mobile,
        college=req.college.strip(),
        department=req.department.strip(),
        year_of_study=req.year_of_study.strip(),
        registration_number=req.registration_number.strip(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    try:
        _send_verification(user)
    except Exception:  # pragma: no cover - never fail registration on mail issues
        pass
    _issue_session(db, response, user)
    return _user_out(user)


@router.post("/login", response_model=UserOut)
def login(req: LoginReq, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    key = f"login:{ip}:{req.email.lower().strip()}"
    if ratelimit.count(key, settings.login_window_seconds) >= settings.login_max_attempts:
        raise HTTPException(429, "Too many login attempts. Please wait and try again.")

    user = db.scalar(select(User).where(func.lower(User.email) == req.email.lower().strip()))
    ok = bool(user) and verify_password(req.password, user.pw_hash)
    if not user:
        verify_nobody(req.password)
    if not ok:
        ratelimit.allow(key, settings.login_max_attempts, settings.login_window_seconds)
        log.warning("login_failed ip=%s email=%s", ip, req.email)
        if ratelimit.count(key, settings.login_window_seconds) >= settings.login_max_attempts:
            # One row per blocked address and account, so the organiser's audit list shows guessing without being flooded.
            db.add(AuditLog(action="login.blocked", target=str(req.email)[:200], detail=f"{settings.login_max_attempts} wrong passwords from {ip}"))
            db.commit()
        raise HTTPException(401, "Invalid email or password.")
    if not user.is_active or user.is_suspended:
        raise HTTPException(403, "Account unavailable. Contact an administrator.")

    _issue_session(db, response, user)
    return _user_out(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db), user: User = Depends(current_user)):
    # Revoke the current session (and optionally all).
    from app.security.crypto import read_session_token

    cookie = request.cookies.get(COOKIE_NAME, "")
    parsed = read_session_token(cookie)
    if parsed:
        _, token_id = parsed
        sess = db.scalar(select(AuthSession).where(AuthSession.token_id == token_id))
        if sess:
            sess.revoked = True
            db.commit()
    response.delete_cookie(COOKIE_NAME, path="/")
    response.delete_cookie("caw_csrf", path="/")
    return {"status": "logged_out"}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return _user_out(user)


@router.post("/verify-email")
def verify_email(req: VerifyEmailReq, db: Session = Depends(get_db)):
    # The token binds to the email; look up candidate users and match.
    for user in db.scalars(select(User)):
        if read_purpose_token(req.token, VERIFY_PURPOSE, user.email) == user.id:
            user.email_verified = True
            db.commit()
            return {"status": "verified"}
    raise HTTPException(400, "Invalid or expired verification link.")


@router.post("/resend-verification")
def resend_verification(req: ResendVerificationReq, request: Request, db: Session = Depends(get_db)):
    if not _email_link_allowed("resend", req.email, request):
        raise HTTPException(429, "Too many requests. Try again later.")
    user = db.scalar(select(User).where(func.lower(User.email) == req.email.lower().strip()))
    if user and not user.email_verified:
        try: _send_verification(user)
        except Exception: pass
    # No user enumeration: always the same response.
    return {"status": "sent"}


@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordReq, request: Request, db: Session = Depends(get_db)):
    if not _email_link_allowed("forgot", req.email, request):
        raise HTTPException(429, "Too many requests. Try again later.")
    user = db.scalar(select(User).where(func.lower(User.email) == req.email.lower().strip()))
    if user:
        try: _send_reset(user)
        except Exception: pass
    # Always 200 regardless of whether the account exists (no enumeration).
    return {"status": "sent"}


@router.post("/reset-password")
def reset_password(req: ResetPasswordReq, db: Session = Depends(get_db)):
    if problem := password_problem(req.new_password):
        raise HTTPException(422, problem)
    for user in db.scalars(select(User)):
        if read_purpose_token(req.token, RESET_PURPOSE, user.pw_hash) == user.id:
            user.pw_hash = hash_password(req.new_password)
            # Revoke all existing sessions on password change.
            for sess in db.scalars(select(AuthSession).where(AuthSession.user_id == user.id)):
                sess.revoked = True
            db.commit()
            return {"status": "reset"}
    raise HTTPException(400, "Invalid or expired reset link.")
