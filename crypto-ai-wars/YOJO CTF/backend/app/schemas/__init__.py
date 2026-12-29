"""Pydantic request/response schemas."""
from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel as _Base, EmailStr, Field, field_validator

# Ids are 32-bit in the database; anything larger is a bad request, not a server error.
DbId = Annotated[int, Field(ge=1, le=2**31 - 1)]


class BaseModel(_Base):
    @field_validator("*", mode="before")
    @classmethod
    def _no_zero_bytes(cls, v):
        if isinstance(v, str) and "\x00" in v:  # PostgreSQL cannot store it
            raise ValueError("Text contains a character that is not allowed.")
        return v


# --- auth ---------------------------------------------------------------
class TeamMemberReq(BaseModel):
    full_name: str = Field(default="", max_length=160)
    registration_number: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=255)
    mobile: str = Field(default="", max_length=20)
    department: str = Field(default="", max_length=120)
    year_of_study: str = Field(default="", max_length=40)
    career_cyber: str = Field(default="", max_length=3)  # "Yes" or "No"
    career_path: str = Field(default="", max_length=120)  # only when "No"


class RegisterReq(BaseModel):
    """A single player, or a leader who registers the whole team."""
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=10, max_length=200)
    mobile: str | None = Field(default=None, max_length=20)
    college: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=120)
    year_of_study: str | None = Field(default=None, max_length=40)
    registration_number: str | None = Field(default=None, max_length=80)
    career_cyber: str = Field(default="", max_length=3)  # "Yes" or "No"
    career_path: str = Field(default="", max_length=120)  # only when "No"
    workshop_rating: str = Field(default="", max_length=40)
    workshop_topic: str = Field(default="", max_length=200)  # empty when they did not attend
    participation: str = Field(default="", max_length=10)  # "single" or "leader"
    team_name: str = Field(default="", max_length=120)
    members: list[TeamMemberReq] = Field(default_factory=list, max_length=100)  # everyone except the leader; no team size rule, the cap only stops abuse


class LoginReq(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordReq(BaseModel):
    email: EmailStr


class ResetPasswordReq(BaseModel):
    token: str
    new_password: str = Field(min_length=10, max_length=200)


class VerifyEmailReq(BaseModel):
    token: str


class ResendVerificationReq(BaseModel):
    email: EmailStr


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    email_verified: bool = False
    team_id: int | None = None
    team_name: str | None = None


# --- teams --------------------------------------------------------------
class CreateTeamReq(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class JoinTeamReq(BaseModel):
    invite_code: str = Field(min_length=4, max_length=32)


# --- challenges / submissions ------------------------------------------
class SubmitFlagReq(BaseModel):
    challenge_code: str = Field(min_length=2, max_length=16)
    flag: str = Field(min_length=1, max_length=400)


class UnlockHintReq(BaseModel):
    hint_id: DbId


class NotesReq(BaseModel):
    challenge_code: str
    body: str = Field(max_length=20000)


class PathQuizReq(BaseModel):
    answers: list[int] = Field(max_length=20)


class ParticipantsReq(BaseModel):
    ids: list[DbId] = Field(min_length=1, max_length=2000)


class FeedbackReq(BaseModel):
    person: int = 0
    overall: str = Field("", max_length=40)
    difficulty: str = Field("", max_length=40)
    organisation: str = Field("", max_length=40)
    recommend: str = Field("", max_length=40)
    workshops: str = Field("", max_length=40)
    workshop: str = Field("", max_length=60)
    topic: str = Field("", max_length=200)
    trainer: str = Field("", max_length=60)
    career_cyber: str = Field("", max_length=40)
    yojo_interest: str = Field("", max_length=40)
    career_path: str = Field("", max_length=120)
    remarks: str = Field("", max_length=1000)


# --- admin --------------------------------------------------------------
class CompetitionConfigReq(BaseModel):
    name: str | None = None
    description: str | None = None
    mode: str | None = None
    max_team_size: int | None = Field(default=None, ge=1, le=100)
    registration_opens_at: str | None = None
    registration_closes_at: str | None = None
    starts_at: str | None = None
    ends_at: str | None = None
    hints_enabled: bool | None = None
    first_blood_bonus: int | None = Field(default=None, ge=0, le=100000)
    ai_assist_enabled: bool | None = None


class AnnouncementReq(BaseModel):
    title: str = Field(max_length=200)
    body: str = Field(max_length=4000)
