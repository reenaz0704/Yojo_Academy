"""Pydantic request/response schemas."""
from __future__ import annotations

from pydantic import BaseModel, EmailStr, Field


# --- auth ---------------------------------------------------------------
class RegisterReq(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=10, max_length=200)
    mobile: str | None = Field(default=None, max_length=20)
    college: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=120)
    year_of_study: str | None = Field(default=None, max_length=40)
    registration_number: str | None = Field(default=None, max_length=80)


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
    hint_id: int


class NotesReq(BaseModel):
    challenge_code: str
    body: str = Field(max_length=20000)


# --- admin --------------------------------------------------------------
class CompetitionConfigReq(BaseModel):
    name: str | None = None
    description: str | None = None
    mode: str | None = None
    max_team_size: int | None = None
    registration_opens_at: str | None = None
    registration_closes_at: str | None = None
    starts_at: str | None = None
    ends_at: str | None = None
    hints_enabled: bool | None = None
    first_blood_bonus: int | None = None
    ai_assist_enabled: bool | None = None


class AnnouncementReq(BaseModel):
    title: str = Field(max_length=200)
    body: str = Field(max_length=4000)
