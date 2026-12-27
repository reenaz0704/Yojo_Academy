"""single-attempt labs: challenge max_attempts + solve forfeit flag

Revision ID: 0004_single_attempt
Revises: 0003_team_roster
Create Date: 2026-12-27
"""
import sqlalchemy as sa
from alembic import op

revision = "0004_single_attempt"
down_revision = "0003_team_roster"
branch_labels = None
depends_on = None


def _has_col(table: str, col: str) -> bool:
    return any(c["name"] == col for c in sa.inspect(op.get_bind()).get_columns(table))


def upgrade() -> None:
    # 0001 builds a fresh database from the current models, so columns may already exist.
    if not _has_col("challenges", "max_attempts"):
        op.add_column("challenges", sa.Column("max_attempts", sa.Integer(), nullable=True))
    if not _has_col("challenge_solves", "forfeit"):
        op.add_column(
            "challenge_solves",
            sa.Column("forfeit", sa.Boolean(), nullable=False, server_default=sa.false()),
        )


def downgrade() -> None:
    if _has_col("challenge_solves", "forfeit"):
        op.drop_column("challenge_solves", "forfeit")
    if _has_col("challenges", "max_attempts"):
        op.drop_column("challenges", "max_attempts")
