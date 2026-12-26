"""Event-day competition control (runs against the database directly).

Usage (inside the backend container):
    python -m scripts.competition status
    python -m scripts.competition start      # go live, lock teams, set starts_at
    python -m scripts.competition pause
    python -m scripts.competition resume
    python -m scripts.competition end         # set ends_at, phase ended
    python -m scripts.competition freeze       # hide live ranking updates
    python -m scripts.competition unfreeze
    python -m scripts.competition publish-results
    python -m scripts.competition announce --title "..." --body "..."

Changes are written to the DB; the public pages (/scoreboard, /projector)
reflect them on their next poll (within ~10s) or on the next scoring event.
"""
from __future__ import annotations

import argparse

from sqlalchemy import select

from app.core.database import SessionLocal, utcnow
from app.models import Announcement, CompetitionPhase, Team
from app.services import competition as comp_svc


def _lock_teams(db) -> None:
    for team in db.scalars(select(Team)):
        team.locked = True


def main() -> None:
    ap = argparse.ArgumentParser(description="Competition control")
    ap.add_argument(
        "action",
        choices=["status", "start", "pause", "resume", "end", "freeze", "unfreeze", "publish-results", "announce"],
    )
    ap.add_argument("--title", default="")
    ap.add_argument("--body", default="")
    args = ap.parse_args()

    with SessionLocal() as db:
        comp = comp_svc.get_competition(db)
        now = utcnow()

        if args.action == "status":
            pass
        elif args.action == "start":
            comp.phase = CompetitionPhase.active
            if not comp.starts_at:
                comp.starts_at = now
            _lock_teams(db)
        elif args.action == "pause":
            comp.phase = CompetitionPhase.paused
        elif args.action == "resume":
            comp.phase = CompetitionPhase.active
        elif args.action == "end":
            comp.phase = CompetitionPhase.ended
            if not comp.ends_at:
                comp.ends_at = now
        elif args.action == "freeze":
            comp.scoreboard_frozen = True
            comp.scoreboard_frozen_at = now
        elif args.action == "unfreeze":
            comp.scoreboard_frozen = False
        elif args.action == "publish-results":
            comp.phase = CompetitionPhase.results_published
            comp.results_public = True
        elif args.action == "announce":
            if not args.title and not args.body:
                ap.error("announce needs --title and/or --body")
            db.add(Announcement(title=args.title, body=args.body))

        db.commit()
        db.refresh(comp)
        print(
            f"phase={comp_svc.effective_phase(comp).value} "
            f"stored={comp.phase.value} frozen={comp.scoreboard_frozen} "
            f"results_public={comp.results_public} "
            f"starts_at={comp.starts_at} ends_at={comp.ends_at}"
        )


if __name__ == "__main__":
    main()
