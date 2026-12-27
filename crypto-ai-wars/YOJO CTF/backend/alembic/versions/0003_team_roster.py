"""store the details of a team's other members with the team

Revision ID: 0003_team_roster
Revises: 0002_submission_ip
Create Date: 2026-12-27
"""
import sqlalchemy as sa
from alembic import op

revision = "0003_team_roster"
down_revision = "0002_submission_ip"
branch_labels = None
depends_on = None


def _has_roster() -> bool:
    return any(c["name"] == "roster" for c in sa.inspect(op.get_bind()).get_columns("teams"))


def upgrade() -> None:
    # 0001 builds a new database from the current models, so the column may already be there.
    if not _has_roster():
        op.add_column("teams", sa.Column("roster", sa.JSON(), nullable=True))


def downgrade() -> None:
    if _has_roster():
        op.drop_column("teams", "roster")
