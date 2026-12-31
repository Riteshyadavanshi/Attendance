"""mark the default training feedback form

Revision ID: 0004_default_feedback_form
Revises: 0003_training_feedback_forms
Create Date: 2026-12-31
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_default_feedback_form"
down_revision = "0003_training_feedback_forms"
branch_labels = None
depends_on = None


def _columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if "feedback_forms" in sa.inspect(op.get_bind()).get_table_names():
        if "is_default" not in _columns("feedback_forms"):
            op.add_column(
                "feedback_forms",
                sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
            )


def downgrade() -> None:
    if "feedback_forms" in sa.inspect(op.get_bind()).get_table_names():
        if "is_default" in _columns("feedback_forms"):
            op.drop_column("feedback_forms", "is_default")
