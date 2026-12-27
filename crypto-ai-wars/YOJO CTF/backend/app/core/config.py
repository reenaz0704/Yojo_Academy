"""Central configuration for Crypto AI Wars, read from the environment.

Every secret has an insecure placeholder default so the app imports in
development, but `validate_production_secrets()` (called at startup) refuses
to boot when any secret is left at its placeholder outside DEBUG mode.
"""
from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# Sentinel placeholder shared by every secret default. Must never reach prod.
PLACEHOLDER = "CHANGE_ME"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    # --- environment ---------------------------------------------------
    environment: str = "development"           # development | production
    debug: bool = True
    event_timezone: str = "Asia/Kolkata"       # display tz; storage is always UTC

    # --- database ------------------------------------------------------
    database_url: str = "postgresql+psycopg2://caw:caw@postgres:5432/cryptoaiwars"
    db_pool_size: int = 10
    db_max_overflow: int = 20
    # Per worker; together they must stay below db_pool_size + db_max_overflow (see app/core/gate.py).
    max_active_requests: int = 12
    max_hashing_requests: int = 6
    # The pages wait longer than this after a solve before they reload the board.
    scoreboard_cache_seconds: float = 1.0

    # --- secrets (all must be overridden in production) ----------------
    # Signs session cookies/tokens.
    session_secret: str = PLACEHOLDER
    # Keys HMAC-SHA256 flag verification digests.
    flag_secret: str = PLACEHOLDER
    # Keys solve tokens / CSRF double-submit tokens.
    csrf_secret: str = PLACEHOLDER
    # Shared with the Yojo Academy server so its admins can see registrations. Empty = the feed is off.
    academy_sync_secret: str = ""

    # --- auth ----------------------------------------------------------
    session_ttl_hours: int = 12
    pbkdf2_iterations: int = 600_000           # OWASP 2023 floor for PBKDF2-SHA256
    cookie_secure: bool = True                 # set false only for plain-HTTP local dev
    cookie_samesite: str = "lax"

    # --- competition defaults (authoritative values live in DB) --------
    flag_format_prefix: str = "CAW"            # CAW{...}

    # --- CORS / origins ------------------------------------------------
    public_origin: str = "http://localhost:3000"   # browser origin of the frontend
    extra_allowed_origins: str = ""                 # comma-separated

    # --- storage -------------------------------------------------------
    # Private challenge tree (manifests + accepted-flag material) — never served.
    challenges_dir: str = "/challenges"
    # Public evidence artifacts are copied here at seed time and served
    # through an authenticated, path-traversal-safe download route.
    evidence_dir: str = "/data/evidence"

    # --- email / SMTP (optional; falls back to a local file outbox) ----
    app_base_url: str = "http://localhost:3000"   # used to build verify/reset links
    smtp_host: str = ""                            # empty -> local file/console mailer
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "Crypto AI Wars <no-reply@cryptoaiwars.local>"
    smtp_starttls: bool = True
    email_outbox_dir: str = "/data/outbox"         # where the fallback mailer writes
    verify_token_ttl_hours: int = 48
    reset_token_ttl_minutes: int = 60
    require_email_verification: bool = False        # if true, unverified users cannot submit

    # --- rate limits (requests / window seconds) -----------------------
    team_min_size: int = 2  # with the leader; same numbers in frontend/app/register/page.tsx
    team_max_size: int = 4
    login_max_attempts: int = 10
    login_window_seconds: int = 300
    submit_max_attempts: int = 20
    submit_window_seconds: int = 60
    # Per internet address, per hour. A whole college shares one address, so these must fit the full crowd.
    register_max_per_ip: int = 3000
    email_link_max_per_ip: int = 300
    email_link_max_per_email: int = 5

    @property
    def allowed_origins(self) -> list[str]:
        origins = [self.public_origin]
        origins += [o.strip() for o in self.extra_allowed_origins.split(",") if o.strip()]
        return origins

    def validate_production_secrets(self) -> None:
        """Fail fast if a secret is still the placeholder in a non-debug run."""
        if self.academy_sync_secret and len(self.academy_sync_secret) < 32:
            raise RuntimeError("Refusing to start: ACADEMY_SYNC_SECRET is shorter than 32 characters.")
        if self.debug and self.environment != "production":
            return
        bad = [
            name
            for name, val in (
                ("SESSION_SECRET", self.session_secret),
                ("FLAG_SECRET", self.flag_secret),
                ("CSRF_SECRET", self.csrf_secret),
            )
            if not val or val == PLACEHOLDER or len(val) < 32
        ]
        if bad:
            raise RuntimeError(
                "Refusing to start: the following secrets are unset, the "
                f"placeholder, or shorter than 32 chars: {', '.join(bad)}. "
                "Generate strong values (e.g. `openssl rand -hex 32`)."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
