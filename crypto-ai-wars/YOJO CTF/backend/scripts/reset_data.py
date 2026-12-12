"""Wipe test/competition PARTICIPANT data for a clean event start.

Deletes: all participant users and their sessions, every submission, solve,
first blood, score event, hint usage, notification and investigation note,
and all teams. Also clears the frozen / results-published flags.

KEEPS: admin users, challenges + flags + hints + attachments, categories,
the competition row and its configuration (name, dates, mode), and the audit log.

This is destructive and cannot be undone. It requires --yes to run.

Usage (inside the backend container):
    python -m scripts.reset_data --yes
"""
from __future__ import annotations

import argparse

from sqlalchemy import delete, func, select

from app.core.database import SessionLocal
from app.models import (
    AuthSession,
    ChallengeSolve,
    Competition,
    FirstBlood,
    FlagSubmission,
    HintUsage,
    InvestigationNote,
    Notification,
    Role,
    ScoreEvent,
    Team,
    User,
)


def main() -> None:
    ap = argparse.ArgumentParser(description="Reset participant/competition data")
    ap.add_argument("--yes", action="store_true", help="confirm destructive reset")
    args = ap.parse_args()

    with SessionLocal() as db:
        participants = db.scalar(
            select(func.count()).select_from(User).where(User.role == Role.participant)
        ) or 0
        solves = db.scalar(select(func.count()).select_from(ChallengeSolve)) or 0

        if not args.yes:
            print(f"Would delete {participants} participant(s) and {solves} solve(s), plus all")
            print("submissions, score events, first bloods, hint usage, notifications and teams.")
            print("Admins, challenges and competition config are kept.")
            print("Re-run with --yes to proceed.")
            return

        # Children first (some reference users via FK).
        for model in (
            Notification,
            InvestigationNote,
            FlagSubmission,
            HintUsage,
            ChallengeSolve,
            FirstBlood,
            ScoreEvent,
            AuthSession,
            Team,
        ):
            db.execute(delete(model))

        db.execute(delete(User).where(User.role == Role.participant))

        comp = db.scalar(select(Competition))
        if comp is not None:
            comp.scoreboard_frozen = False
            comp.scoreboard_frozen_at = None
            comp.results_public = False

        db.commit()
        print(f"Reset complete. Removed {participants} participant(s) and {solves} solve(s); board is clear.")


if __name__ == "__main__":
    main()
