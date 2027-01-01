"""store the career and workshop answers from registration

Revision ID: 0005_survey
Revises: 0004_single_attempt
Create Date: 2026-12-28
"""
import sqlalchemy as sa
from alembic import op

revision = "0005_survey"
down_revision = "0004_single_attempt"
branch_labels = None
depends_on = None


def _has_survey() -> bool:
    return any(c["name"] == "survey" for c in sa.inspect(op.get_bind()).get_columns("users"))


def upgrade() -> None:
    # 0001 builds a new database from the current models, so the column may already be there.
    if not _has_survey():
        op.add_column("users", sa.Column("survey", sa.JSON(), nullable=True))


def downgrade() -> None:
    if _has_survey():
        op.drop_column("users", "survey")
