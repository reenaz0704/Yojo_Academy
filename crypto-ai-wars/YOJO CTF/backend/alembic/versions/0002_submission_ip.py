"""store the player's internet address with each flag submission

Revision ID: 0002_submission_ip
Revises: 0001_initial
Create Date: 2026-12-24
"""
import sqlalchemy as sa
from alembic import op

revision = "0002_submission_ip"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def _has_ip() -> bool:
    return any(c["name"] == "ip" for c in sa.inspect(op.get_bind()).get_columns("flag_submissions"))


def upgrade() -> None:
    # 0001 builds a new database from the current models, so the column may already be there.
    if not _has_ip():
        op.add_column("flag_submissions", sa.Column("ip", sa.String(45), nullable=True))


def downgrade() -> None:
    if _has_ip():
        op.drop_column("flag_submissions", "ip")
