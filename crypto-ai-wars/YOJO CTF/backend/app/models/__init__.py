"""SQLAlchemy ORM models for Crypto AI Wars.

Scoring is an append-only ledger: `ScoreEvent` rows are the single source of
truth. A competitor's total is the SUM of their score events, so solves,
hint penalties and admin adjustments all reconcile from one place and can be
audited. `ChallengeSolve` and `FirstBlood` carry DB uniqueness constraints
that make duplicate awards and first-blood races impossible at the storage
layer.
"""
from __future__ import annotations

import datetime as dt
import enum

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, utcnow


# --------------------------------------------------------------------------
# Enumerations
# --------------------------------------------------------------------------
class Role(str, enum.Enum):
    participant = "participant"
    admin = "admin"


class Difficulty(str, enum.Enum):
    easy = "easy"
    medium = "medium"
    hard = "hard"
    extreme = "extreme"


class ChallengeStatus(str, enum.Enum):
    draft = "draft"
    published = "published"
    locked = "locked"
    archived = "archived"


class CompetitionPhase(str, enum.Enum):
    upcoming = "upcoming"
    registration_open = "registration_open"
    registration_closed = "registration_closed"
    active = "active"
    paused = "paused"
    ended = "ended"
    results_published = "results_published"


class ScoreEventKind(str, enum.Enum):
    solve = "solve"
    hint_penalty = "hint_penalty"
    first_blood_bonus = "first_blood_bonus"
    admin_adjustment = "admin_adjustment"


class CompetitionMode(str, enum.Enum):
    individual = "individual"
    team = "team"


_ts = lambda: mapped_column(DateTime(timezone=True), default=utcnow)  # noqa: E731


# --------------------------------------------------------------------------
# Users, sessions, teams
# --------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(160))
    # Authentication
    pw_hash: Mapped[str] = mapped_column(String(256))
    role: Mapped[Role] = mapped_column(SAEnum(Role, name="role"), default=Role.participant)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_suspended: Mapped[bool] = mapped_column(Boolean, default=False)
    # Registration profile (optional fields configurable by admin)
    mobile: Mapped[str | None] = mapped_column(String(20), nullable=True)
    college: Mapped[str | None] = mapped_column(String(200), nullable=True)
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    year_of_study: Mapped[str | None] = mapped_column(String(40), nullable=True)
    registration_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # {"career_cyber", "career_path", "workshop_rating", "workshop_topic", "quiz", "ended_at", "feedback"}; empty for accounts made before 28 Dec.
    survey: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    team_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[dt.datetime] = _ts()

    team: Mapped["Team | None"] = relationship(back_populates="members", foreign_keys=[team_id])
    sessions: Mapped[list["AuthSession"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class AuthSession(Base):
    """Server-side session record enabling revocation of issued tokens."""
    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # jti
    created_at: Mapped[dt.datetime] = _ts()
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)

    user: Mapped[User] = relationship(back_populates="sessions")


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    invite_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    captain_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # set at competition start
    # The other members, as the leader typed them: they have no accounts, the team shares the leader's login.
    # [{"full_name", "registration_number", "email", "mobile", "department", "year_of_study", "career_cyber", "career_path"}]; the college is the leader's.
    roster: Mapped[list[dict] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[dt.datetime] = _ts()

    members: Mapped[list[User]] = relationship(
        back_populates="team", foreign_keys=[User.team_id]
    )


# --------------------------------------------------------------------------
# Competition configuration
# --------------------------------------------------------------------------
class Competition(Base):
    """Single-row competition configuration (id=1)."""
    __tablename__ = "competition"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160), default="Crypto AI Wars")
    description: Mapped[str] = mapped_column(Text, default="")
    phase: Mapped[CompetitionPhase] = mapped_column(
        SAEnum(CompetitionPhase, name="competition_phase"), default=CompetitionPhase.upcoming
    )
    mode: Mapped[CompetitionMode] = mapped_column(
        SAEnum(CompetitionMode, name="competition_mode"), default=CompetitionMode.individual
    )
    max_team_size: Mapped[int] = mapped_column(Integer, default=4)

    registration_opens_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    registration_closes_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    starts_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    scoreboard_frozen: Mapped[bool] = mapped_column(Boolean, default=False)
    scoreboard_frozen_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    results_public: Mapped[bool] = mapped_column(Boolean, default=False)

    hints_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    first_blood_bonus: Mapped[int] = mapped_column(Integer, default=0)  # disabled by default
    ai_assist_enabled: Mapped[bool] = mapped_column(Boolean, default=False)

    # Which registration fields are required (JSON-ish CSV for simplicity).
    required_fields: Mapped[str] = mapped_column(
        String(400), default="full_name,email,password,college,department,year_of_study,registration_number"
    )

    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


# --------------------------------------------------------------------------
# Challenges
# --------------------------------------------------------------------------
class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(40), unique=True, index=True)  # threat-hunting | cryptography
    name: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str] = mapped_column(String(40), default="shield")


class Challenge(Base):
    __tablename__ = "challenges"
    __table_args__ = (
        Index("ix_challenge_status_cat", "status", "category_id"),
        CheckConstraint("points >= 0", name="ck_challenge_points_nonneg"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)  # TH-001, CR-005
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")  # mission briefing (markdown-ish)
    objective: Mapped[str] = mapped_column(Text, default="")

    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    secondary_category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    difficulty: Mapped[Difficulty] = mapped_column(SAEnum(Difficulty, name="difficulty"))
    points: Mapped[int] = mapped_column(Integer)

    status: Mapped[ChallengeStatus] = mapped_column(
        SAEnum(ChallengeStatus, name="challenge_status"), default=ChallengeStatus.draft
    )
    release_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    order: Mapped[int] = mapped_column(Integer, default=100)
    flag_format: Mapped[str] = mapped_column(String(80), default="CAW{...}")
    workspace: Mapped[str] = mapped_column(String(40), default="generic")  # threat | crypto | generic | phish-inbox
    # NULL = unlimited retries (normal). A positive value is the maximum number
    # of format-valid guesses; exhausting them without a correct flag forfeits
    # the challenge (recorded as a 0-point completion that still unlocks the next).
    max_attempts: Mapped[int | None] = mapped_column(Integer, nullable=True)

    category: Mapped[Category] = relationship(foreign_keys=[category_id])
    secondary_category: Mapped[Category | None] = relationship(foreign_keys=[secondary_category_id])
    attachments: Mapped[list["ChallengeAttachment"]] = relationship(
        back_populates="challenge", cascade="all, delete-orphan"
    )
    hints: Mapped[list["Hint"]] = relationship(
        back_populates="challenge", cascade="all, delete-orphan", order_by="Hint.order"
    )
    flags: Mapped[list["ChallengeFlag"]] = relationship(
        back_populates="challenge", cascade="all, delete-orphan"
    )


class ChallengeAttachment(Base):
    __tablename__ = "challenge_attachments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    # Path relative to EVIDENCE_DIR; served only via authenticated download route.
    storage_path: Mapped[str] = mapped_column(String(512))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    sha256: Mapped[str] = mapped_column(String(64), default="")

    challenge: Mapped[Challenge] = relationship(back_populates="attachments")


class ChallengeFlag(Base):
    """Accepted flag verification material. Stores only an HMAC-SHA256 digest
    of the normalized flag keyed by FLAG_SECRET — never the plaintext flag."""
    __tablename__ = "challenge_flags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), index=True)
    digest: Mapped[str] = mapped_column(String(64))  # hex HMAC-SHA256
    case_sensitive: Mapped[bool] = mapped_column(Boolean, default=True)

    challenge: Mapped[Challenge] = relationship(back_populates="flags")


class Hint(Base):
    __tablename__ = "hints"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), index=True)
    order: Mapped[int] = mapped_column(Integer, default=1)
    body: Mapped[str] = mapped_column(Text)
    cost: Mapped[int] = mapped_column(Integer, default=0)

    challenge: Mapped[Challenge] = relationship(back_populates="hints")


# --------------------------------------------------------------------------
# Submissions, solves, scoring ledger, achievements
# --------------------------------------------------------------------------
class HintUsage(Base):
    """One row per (competitor, hint). Unique constraint stops double-charging."""
    __tablename__ = "hint_usage"
    __table_args__ = (
        UniqueConstraint("competitor_key", "hint_id", name="uq_hint_usage"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)  # "u:<id>" or "t:<id>"
    hint_id: Mapped[int] = mapped_column(ForeignKey("hints.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[dt.datetime] = _ts()


class FlagSubmission(Base):
    __tablename__ = "flag_submissions"
    __table_args__ = (
        Index("ix_submission_competitor", "competitor_key", "challenge_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"))
    correct: Mapped[bool] = mapped_column(Boolean)
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    created_at: Mapped[dt.datetime] = _ts()


class ChallengeSolve(Base):
    """Authoritative 'this competitor solved this challenge'. Unique per
    (competitor, challenge) so repeated correct submissions never double-score."""
    __tablename__ = "challenge_solves"
    __table_args__ = (
        UniqueConstraint("competitor_key", "challenge_id", name="uq_solve"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), index=True)
    solved_at: Mapped[dt.datetime] = _ts()
    # True = the challenge was CLOSED without a correct flag (a single/limited
    # attempt lab that was exhausted). It completes the challenge for progression
    # but awards no ScoreEvent, so it never contributes points or first blood.
    forfeit: Mapped[bool] = mapped_column(Boolean, default=False)


class FirstBlood(Base):
    """First solver of a challenge. Unique per challenge → race-safe."""
    __tablename__ = "first_bloods"
    __table_args__ = (
        UniqueConstraint("challenge_id", name="uq_first_blood_challenge"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"))
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[dt.datetime] = _ts()


class ScoreEvent(Base):
    """Append-only scoring ledger. A competitor's total = SUM(points)."""
    __tablename__ = "score_events"
    __table_args__ = (
        Index("ix_score_competitor", "competitor_key"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[ScoreEventKind] = mapped_column(SAEnum(ScoreEventKind, name="score_event_kind"))
    points: Mapped[int] = mapped_column(Integer)  # may be negative (penalties)
    challenge_id: Mapped[int | None] = mapped_column(ForeignKey("challenges.id", ondelete="SET NULL"), nullable=True)
    note: Mapped[str] = mapped_column(String(255), default="")
    created_at: Mapped[dt.datetime] = _ts()


# --------------------------------------------------------------------------
# Communication, notes, audit
# --------------------------------------------------------------------------
class Announcement(Base):
    __tablename__ = "announcements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[dt.datetime] = _ts()


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notif_user_read", "user_id", "read"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[dt.datetime] = _ts()


class InvestigationNote(Base):
    """Private per-competitor scratch notes for a challenge."""
    __tablename__ = "investigation_notes"
    __table_args__ = (UniqueConstraint("competitor_key", "challenge_id", name="uq_notes"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    competitor_key: Mapped[str] = mapped_column(String(32), index=True)
    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(120))
    target: Mapped[str] = mapped_column(String(200), default="")
    detail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[dt.datetime] = _ts()


__all__ = [
    "Role", "Difficulty", "ChallengeStatus", "CompetitionPhase", "ScoreEventKind",
    "CompetitionMode", "User", "AuthSession", "Team", "Competition", "Category",
    "Challenge", "ChallengeAttachment", "ChallengeFlag", "Hint", "HintUsage",
    "FlagSubmission", "ChallengeSolve", "FirstBlood", "ScoreEvent", "Announcement",
    "Notification", "InvestigationNote", "AuditLog",
]
