"""Low-level security primitives: password hashing, flag digests, tokens.

Flags are never stored in plaintext. A challenge's accepted flag is stored as
HMAC-SHA256(FLAG_SECRET, "<challenge_code>:<normalized_flag>"). Verification
recomputes the digest and compares constant-time, so neither the flag nor a
reversible hash is ever persisted or returned to a participant.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import time

from app.core.config import settings

# --------------------------------------------------------------------------
# Password hashing — PBKDF2-SHA256 with per-user salt and a reviewed work
# factor. Format: pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>
# --------------------------------------------------------------------------
_ALGO = "pbkdf2_sha256"


def hash_password(password: str, *, iterations: int | None = None) -> str:
    iterations = iterations or settings.pbkdf2_iterations
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    return f"{_ALGO}${iterations}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters, salt_hex, hash_hex = stored.split("$")
        if algo != _ALGO:
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


_DUMMY_HASH = ""


def verify_nobody(password: str) -> None:
    """Spend the time of a real check when the account does not exist, so timing does not reveal who is registered."""
    global _DUMMY_HASH
    _DUMMY_HASH = _DUMMY_HASH or hash_password("nobody")
    verify_password(password, _DUMMY_HASH)


def needs_rehash(stored: str) -> bool:
    try:
        _, iters, _, _ = stored.split("$")
        return int(iters) < settings.pbkdf2_iterations
    except Exception:
        return True


# --------------------------------------------------------------------------
# Flag digests
# --------------------------------------------------------------------------
def normalize_flag(flag: str, *, case_sensitive: bool = True) -> str:
    f = flag.strip()
    return f if case_sensitive else f.lower()


def flag_digest(challenge_code: str, flag: str, *, case_sensitive: bool = True) -> str:
    msg = f"{challenge_code}:{normalize_flag(flag, case_sensitive=case_sensitive)}".encode()
    return hmac.new(settings.flag_secret.encode(), msg, hashlib.sha256).hexdigest()


def verify_flag_digest(challenge_code: str, submitted: str, digest: str, *, case_sensitive: bool = True) -> bool:
    candidate = flag_digest(challenge_code, submitted, case_sensitive=case_sensitive)
    return hmac.compare_digest(candidate, digest)


# --------------------------------------------------------------------------
# Session tokens — signed, expiring, with a jti for server-side revocation.
# Payload: <user_id>|<jti>|<exp>|<sig>, base64url-encoded.
# --------------------------------------------------------------------------
def _session_key() -> bytes:
    return (settings.session_secret or settings.flag_secret).encode()


def new_token_id() -> str:
    return secrets.token_hex(16)


def make_session_token(user_id: int, token_id: str, ttl_hours: int | None = None) -> tuple[str, int]:
    ttl = (ttl_hours or settings.session_ttl_hours) * 3600
    exp = int(time.time()) + ttl
    payload = f"{user_id}|{token_id}|{exp}"
    sig = hmac.new(_session_key(), payload.encode(), hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(f"{payload}|{sig}".encode()).decode()
    return token, exp


def read_session_token(token: str) -> tuple[int, str] | None:
    """Return (user_id, token_id) if the signature and expiry are valid."""
    try:
        raw = base64.urlsafe_b64decode(token.encode()).decode()
        user_id, token_id, exp, sig = raw.rsplit("|", 3)
        good = hmac.new(_session_key(), f"{user_id}|{token_id}|{exp}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(good, sig):
            return None
        if int(exp) < int(time.time()):
            return None
        return int(user_id), token_id
    except Exception:
        return None


# --------------------------------------------------------------------------
# CSRF double-submit token (bound to the session token id).
# --------------------------------------------------------------------------
def csrf_token(token_id: str) -> str:
    return hmac.new(settings.csrf_secret.encode(), token_id.encode(), hashlib.sha256).hexdigest()


def verify_csrf(token_id: str, submitted: str) -> bool:
    return hmac.compare_digest(csrf_token(token_id), submitted or "")


# --------------------------------------------------------------------------
# Purpose-bound, expiring tokens (email verification, password reset).
# Payload: <user_id>|<purpose>|<binding>|<exp>|<sig>, base64url-encoded.
# `binding` lets us invalidate a token when relevant state changes (e.g. a
# reset token keyed to the current password hash becomes invalid after reset).
# --------------------------------------------------------------------------
def _purpose_key() -> bytes:
    return (settings.csrf_secret or settings.session_secret or settings.flag_secret).encode()


def make_purpose_token(user_id: int, purpose: str, binding: str, ttl_seconds: int) -> str:
    exp = int(time.time()) + ttl_seconds
    bind = hashlib.sha256(binding.encode()).hexdigest()[:16]
    payload = f"{user_id}|{purpose}|{bind}|{exp}"
    sig = hmac.new(_purpose_key(), payload.encode(), hashlib.sha256).hexdigest()
    return base64.urlsafe_b64encode(f"{payload}|{sig}".encode()).decode()


def read_purpose_token(token: str, purpose: str, binding: str) -> int | None:
    """Return user_id if the token is valid for this purpose+binding and unexpired."""
    try:
        raw = base64.urlsafe_b64decode(token.encode()).decode()
        user_id, tok_purpose, bind, exp, sig = raw.rsplit("|", 4)
        good = hmac.new(_purpose_key(), f"{user_id}|{tok_purpose}|{bind}|{exp}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(good, sig):
            return None
        if tok_purpose != purpose:
            return None
        if bind != hashlib.sha256(binding.encode()).hexdigest()[:16]:
            return None
        if int(exp) < int(time.time()):
            return None
        return int(user_id)
    except Exception:
        return None
