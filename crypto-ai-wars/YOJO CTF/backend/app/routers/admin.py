"""Administrative dashboard API. All routes require an admin session."""
from __future__ import annotations

import csv
import datetime as dt
import io

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.database import aware, get_db, utcnow
from app.models import (
    Announcement,
    AuditLog,
    Challenge,
    ChallengeSolve,
    ChallengeStatus,
    Competition,
    CompetitionMode,
    CompetitionPhase,
    FlagSubmission,
    InvestigationNote,
    Role,
    ScoreEvent,
    Team,
    User,
)
from app.schemas import AnnouncementReq, CompetitionConfigReq, DbId, ParticipantsReq
from app.security.deps import current_user, require_admin, require_csrf
from app.services import competition as comp_svc, feedback
from app.services.events import publish
from app.services.scoreboard import build_scoreboard

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def _audit(db: Session, actor: User, action: str, target: str = "", detail: str = "") -> None:
    db.add(AuditLog(actor_id=actor.id, action=action, target=target, detail=detail))


def _parse_dt(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    s = value.replace("Z", "+00:00")
    try:
        parsed = dt.datetime.fromisoformat(s)
    except ValueError:
        raise HTTPException(422, f"Not a valid date and time: {value[:40]}") from None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed


def _csv_safe(value) -> str:
    """Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)."""
    s = "" if value is None else str(value)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    comp = comp_svc.get_competition(db)
    total_users = db.scalar(select(func.count()).select_from(User).where(User.role == Role.participant)) or 0
    total_teams = db.scalar(select(func.count()).select_from(Team)) or 0
    members = sum(len(r or []) for r in db.scalars(select(Team.roster)))  # they have no accounts of their own
    subs = db.scalar(select(func.count()).select_from(FlagSubmission)) or 0
    ok_subs = db.scalar(select(func.count()).select_from(FlagSubmission).where(FlagSubmission.correct)) or 0

    solve_rates = []
    for ch in db.scalars(select(Challenge).order_by(Challenge.points, Challenge.code)):
        n = db.scalar(select(func.count()).select_from(ChallengeSolve).where(
            ChallengeSolve.challenge_id == ch.id, ChallengeSolve.forfeit == False)) or 0  # noqa: E712
        forfeits = db.scalar(select(func.count()).select_from(ChallengeSolve).where(
            ChallengeSolve.challenge_id == ch.id, ChallengeSolve.forfeit == True)) or 0  # noqa: E712
        solve_rates.append({"code": ch.code, "name": ch.name, "solves": n, "forfeits": forfeits, "status": ch.status.value})

    return {
        "phase": comp_svc.effective_phase(comp).value,
        "stored_phase": comp.phase.value,
        "totals": {
            "people": total_users + members,
            "participants": total_users,
            "teams": total_teams,
            "submissions": subs,
            "successful_submissions": ok_subs,
            "failed_submissions": subs - ok_subs,
        },
        "challenge_solve_rates": solve_rates,
        "top": build_scoreboard(db, comp)[:10],
    }


@router.get("/config")
def get_config(db: Session = Depends(get_db)):
    comp = comp_svc.get_competition(db)
    return {
        "name": comp.name, "description": comp.description, "mode": comp.mode.value,
        "max_team_size": comp.max_team_size,
        "registration_opens_at": comp.registration_opens_at.isoformat() if comp.registration_opens_at else None,
        "registration_closes_at": comp.registration_closes_at.isoformat() if comp.registration_closes_at else None,
        "starts_at": comp.starts_at.isoformat() if comp.starts_at else None,
        "ends_at": comp.ends_at.isoformat() if comp.ends_at else None,
        "hints_enabled": comp.hints_enabled, "first_blood_bonus": comp.first_blood_bonus,
        "ai_assist_enabled": comp.ai_assist_enabled, "stored_phase": comp.phase.value,
    }


@router.post("/config", dependencies=[Depends(require_csrf)])
def set_config(req: CompetitionConfigReq, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    if req.name is not None:
        comp.name = req.name
    if req.description is not None:
        comp.description = req.description
    if req.mode is not None:
        if req.mode not in {x.value for x in CompetitionMode}:
            raise HTTPException(422, "Mode must be individual or team.")
        comp.mode = CompetitionMode(req.mode)
    if req.max_team_size is not None:
        comp.max_team_size = max(1, req.max_team_size)
    if req.hints_enabled is not None:
        comp.hints_enabled = req.hints_enabled
    if req.first_blood_bonus is not None:
        comp.first_blood_bonus = max(0, req.first_blood_bonus)
    if req.ai_assist_enabled is not None:
        comp.ai_assist_enabled = req.ai_assist_enabled
    for field in ("registration_opens_at", "registration_closes_at", "starts_at", "ends_at"):
        val = getattr(req, field)
        if val is not None:
            setattr(comp, field, _parse_dt(val))
    _audit(db, admin, "config.update")
    db.commit()
    return {"status": "updated"}


@router.post("/competition/{action}", dependencies=[Depends(require_csrf)])
def control(action: str, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    comp = comp_svc.get_competition(db)
    now = utcnow()
    actions = {
        "start": lambda: (setattr(comp, "phase", CompetitionPhase.active),
                          comp.starts_at or setattr(comp, "starts_at", now),
                          _lock_teams(db)),
        "pause": lambda: setattr(comp, "phase", CompetitionPhase.paused),
        # An end time that has passed would end it again at once (pressing End by mistake must be undoable).
        "resume": lambda: (setattr(comp, "phase", CompetitionPhase.active),
                           aware(comp.ends_at) and aware(comp.ends_at) <= now and setattr(comp, "ends_at", None)),
        "end": lambda: (setattr(comp, "phase", CompetitionPhase.ended),
                        setattr(comp, "ends_at", comp.ends_at or now)),
        "publish-results": lambda: (setattr(comp, "phase", CompetitionPhase.results_published),
                                    setattr(comp, "results_public", True)),
        "freeze": lambda: (setattr(comp, "scoreboard_frozen", True),
                           setattr(comp, "scoreboard_frozen_at", now)),
        "unfreeze": lambda: setattr(comp, "scoreboard_frozen", False),
    }
    if action not in actions:
        raise HTTPException(404, "Unknown action.")
    actions[action]()
    _audit(db, admin, f"competition.{action}")
    db.commit()
    publish("phase", {"phase": comp_svc.effective_phase(comp).value})
    publish("scoreboard_dirty", {})
    return {"status": "ok", "phase": comp_svc.effective_phase(comp).value}


def _lock_teams(db: Session) -> None:
    for team in db.scalars(select(Team)):
        team.locked = True


@router.post("/announcements", dependencies=[Depends(require_csrf)])
def post_announcement(req: AnnouncementReq, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    a = Announcement(title=req.title, body=req.body)
    db.add(a)
    _audit(db, admin, "announcement.create", target=req.title)
    db.commit()
    publish("announcement", {"title": req.title, "body": req.body})
    return {"status": "posted", "id": a.id}


@router.get("/participants")
def participants(db: Session = Depends(get_db)):
    rows = db.scalars(select(User).where(User.role == Role.participant).order_by(User.created_at)).all()
    return {
        "participants": [
            {
                "id": u.id, "full_name": u.full_name, "email": u.email, "mobile": u.mobile,
                "college": u.college, "department": u.department, "year_of_study": u.year_of_study,
                "registration_number": u.registration_number, "survey": u.survey or {},
                "team": u.team.name if u.team else None,
                "members": (u.team.roster or []) if u.team else [],
                "suspended": u.is_suspended, "created_at": u.created_at.isoformat(),
            }
            for u in rows
        ]
    }


@router.post("/participants/{user_id}/{action}", dependencies=[Depends(require_csrf)])
def manage_participant(user_id: DbId, action: str, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    u = db.get(User, user_id)
    if u is None or u.role != Role.participant:
        raise HTTPException(404, "Participant not found.")
    email = u.email
    if action == "suspend":
        u.is_suspended = True
    elif action == "reactivate":
        u.is_suspended = False
    elif action == "reopen":  # the player pressed End CTF by mistake
        db.refresh(u, with_for_update=True)
        u.survey = {k: v for k, v in (u.survey or {}).items() if k != "ended_at"}
    elif action == "delete":
        _delete_participant(db, u)
    else:
        raise HTTPException(404, "Unknown action.")
    _audit(db, admin, f"participant.{action}", target=email)
    db.commit()
    if action == "delete":
        publish("scoreboard_dirty", {})
    return {"status": "ok"}


@router.post("/participants-many/{action}", dependencies=[Depends(require_csrf)])
def manage_participants(action: str, req: ParticipantsReq, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    """The same actions for every ticked account at once: all of them or none."""
    if action not in ("suspend", "reactivate", "delete"):
        raise HTTPException(404, "Unknown action.")
    users = db.scalars(select(User).where(User.id.in_(req.ids), User.role == Role.participant)).all()
    if len(users) != len(set(req.ids)):
        raise HTTPException(409, "Some of these accounts are gone. Refresh the page and tick them again.")
    for u in users:
        _audit(db, admin, f"participant.{action}", target=u.email)
        if action == "delete":
            _delete_participant(db, u)
        else:
            u.is_suspended = action == "suspend"
    db.commit()
    if action == "delete":
        publish("scoreboard_dirty", {})
    return {"status": "ok", "count": len(users)}


def _delete_participant(db: Session, u: User) -> None:
    """Remove a suspended account for good, with its points, answers and team."""
    if not u.is_suspended:
        raise HTTPException(409, "Suspend this account first, then delete it.")
    team = u.team
    last = team is not None and not db.scalar(select(func.count()).select_from(User).where(User.team_id == team.id, User.id != u.id))
    keys = [f"u:{u.id}"] + ([f"t:{team.id}"] if last else [])
    # These two are kept by competitor, not by account; everything else goes with the account (ON DELETE CASCADE).
    db.execute(delete(ScoreEvent).where(ScoreEvent.competitor_key.in_(keys)))
    db.execute(delete(InvestigationNote).where(InvestigationNote.competitor_key.in_(keys)))
    db.execute(delete(User).where(User.id == u.id))
    if last:
        db.execute(delete(Team).where(Team.id == team.id))


@router.get("/challenges")
def admin_challenges(db: Session = Depends(get_db)):
    """Challenge list WITHOUT any flag material."""
    rows = db.scalars(select(Challenge).order_by(Challenge.points, Challenge.code)).all()
    return {
        "challenges": [
            {
                "id": c.id, "code": c.code, "name": c.name,
                "category": c.category.slug, "difficulty": c.difficulty.value,
                "points": c.points, "status": c.status.value,
                "flag_count": len(c.flags), "hint_count": len(c.hints),
                "attachment_count": len(c.attachments),
            }
            for c in rows
        ]
    }


@router.post("/challenges/{code}/{action}", dependencies=[Depends(require_csrf)])
def challenge_action(code: str, action: str, db: Session = Depends(get_db), admin: User = Depends(current_user)):
    ch = db.scalar(select(Challenge).where(Challenge.code == code.upper()))
    if ch is None:
        raise HTTPException(404, "Challenge not found.")
    mapping = {
        "publish": ChallengeStatus.published, "unpublish": ChallengeStatus.draft,
        "lock": ChallengeStatus.locked, "archive": ChallengeStatus.archived,
    }
    if action not in mapping:
        raise HTTPException(404, "Unknown action.")
    ch.status = mapping[action]
    _audit(db, admin, f"challenge.{action}", target=ch.code)
    db.commit()
    publish("challenge", {"code": ch.code, "status": ch.status.value})
    return {"status": "ok", "challenge_status": ch.status.value}


@router.get("/submissions")
def submissions(limit: int = 100, db: Session = Depends(get_db)):
    from app.models import Challenge as _C
    limit = max(1, min(limit, 500))
    rows = db.scalars(
        select(FlagSubmission).order_by(FlagSubmission.created_at.desc()).limit(limit)
    ).all()
    codes = {c.id: c.code for c in db.scalars(select(_C))}
    users = {u.id: u.full_name for u in db.scalars(select(User))}
    return {
        "submissions": [
            {
                "id": s.id, "competitor": s.competitor_key, "user": users.get(s.user_id, str(s.user_id)),
                "challenge": codes.get(s.challenge_id, str(s.challenge_id)),
                "correct": s.correct, "ip": s.ip, "at": s.created_at.isoformat(),
            }
            for s in rows
        ]
    }


@router.get("/suspicious")
def suspicious(db: Session = Depends(get_db)):
    """Review signals only — NOT proof of cheating. Requires admin judgement."""
    fail_counts = db.execute(
        select(FlagSubmission.competitor_key, func.count())
        .where(FlagSubmission.correct == False)  # noqa: E712
        .group_by(FlagSubmission.competitor_key)
    ).all()
    users = {u.id: u.full_name for u in db.scalars(select(User))}

    def label(key: str) -> str:
        if key.startswith("u:"):
            return users.get(int(key[2:]), key)
        return key

    flagged = [
        {"competitor": label(k), "failed_submissions": n}
        for k, n in fail_counts if n >= 15
    ]
    flagged.sort(key=lambda x: -x["failed_submissions"])
    return {"note": "Review signals only; confirm before any action.", "high_failure_rate": flagged}


@router.get("/audit")
def audit_log(db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(200)).all()
    return {
        "entries": [
            {"id": r.id, "actor_id": r.actor_id, "action": r.action, "target": r.target,
             "detail": r.detail, "created_at": r.created_at.isoformat()}
            for r in rows
        ]
    }


@router.get("/export/{what}")
def export(what: str, db: Session = Depends(get_db)):
    buf = io.StringIO()
    w = csv.writer(buf)
    if what == "participants":
        w.writerow(["id", "full_name", "email", "mobile", "college", "department", "year", "reg_no", "team", "participant_type",
                    "career_in_cyber_security", "other_career_path", "workshop_rating", "interesting_topic",
                    "path_quiz", "offensive_percent", "defensive_percent", "grc_percent"])
        # One row per person: the leader, who has the account, then the other members of the team.
        for u in db.scalars(select(User).where(User.role == Role.participant).order_by(User.id)):
            s = u.survey or {}
            quiz = s.get("quiz") or {}
            pct = quiz.get("percentages") or {}
            w.writerow([_csv_safe(x) for x in [
                u.id, u.full_name, u.email, u.mobile, u.college, u.department, u.year_of_study,
                u.registration_number, u.team.name if u.team else "", "Team leader" if u.team else "Single player",
                s.get("career_cyber", ""), s.get("career_path", ""), s.get("workshop_rating", ""), s.get("workshop_topic", ""),
                quiz.get("path", ""), pct.get("Offensive", ""), pct.get("Defensive", ""), pct.get("GRC", ""),
            ]])
            for m in (u.team.roster or []) if u.team else []:
                w.writerow([_csv_safe(x) for x in [
                    "", m["full_name"], m["email"], m["mobile"], u.college, m.get("department", ""),
                    m.get("year_of_study", ""), m["registration_number"], u.team.name, "Team member",
                    m.get("career_cyber", ""), m.get("career_path", ""), "", "", "", "", "", "",
                ]])
    elif what == "feedback":
        w.writerow(["team", "full_name", "email", "mobile", "college", "department", "year", "reg_no", "ctf", "difficulty",
                    "organisation", "recommend", "workshops", "workshop_day", "liked_topic", "favourite_trainer",
                    "career_in_cyber_security", "yojo_solutions", "other_career", "remarks", "sent_at_utc"])
        for u in db.scalars(select(User).where(User.role == Role.participant).order_by(User.id)):
            done = feedback.answers(u)
            for p in feedback.people(u):
                if not (a := done.get(str(p["person"]))):
                    continue
                w.writerow([_csv_safe(x) for x in [
                    u.team.name if u.team else "Single player", p["full_name"], p["email"], p["mobile"], p["college"],
                    p["department"], p["year_of_study"], p["registration_number"], a["overall"], a["difficulty"],
                    a["organisation"], a["recommend"], a["workshops"], a["workshop"], a["topic"], a["trainer"], a["career_cyber"],
                    a["yojo_interest"], a["career_path"], a["remarks"], a["at"][:19].replace("T", " "),
                ]])
    elif what == "scoreboard":
        comp = comp_svc.get_competition(db)
        w.writerow(["rank", "name", "total", "solved", "threat_solves", "crypto_solves", "first_bloods"])
        for e in build_scoreboard(db, comp):
            w.writerow([_csv_safe(x) for x in [
                e["rank"], e["name"], e["total"], e["solved"],
                e["threat_solves"], e["crypto_solves"], e["first_bloods"],
            ]])
    else:
        raise HTTPException(404, "Unknown export.")
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="caw_{what}.csv"'},
    )
