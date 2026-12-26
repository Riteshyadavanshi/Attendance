"""training portal: employee master fields, catalog fields, enrollments, feedback, OTP

Revision ID: 0002_training_portal
Revises: 0001_employee_profile_fields
Create Date: 2026-12-26

Safe on databases bootstrapped with metadata.create_all: existing columns and
tables are skipped.
"""

import sqlalchemy as sa

from alembic import op

revision = "0002_training_portal"
down_revision = "0001_employee_profile_fields"
branch_labels = None
depends_on = None

OPEN_ENROLLMENT = sa.text("status IN ('Selected', 'In_Progress')")


def _columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def _add_missing(table: str, columns: list[sa.Column]) -> set[str]:
    existing = _columns(table)
    added = set()
    for column in columns:
        if column.name not in existing:
            op.add_column(table, column)
            added.add(column.name)
    return added


def upgrade() -> None:
    _add_missing(
        "users",
        [sa.Column("is_activated", sa.Boolean(), nullable=False, server_default=sa.true())],
    )

    added = _add_missing(
        "employees",
        [
            sa.Column("cadre", sa.String(100)),
            sa.Column("zone", sa.String(100)),
            sa.Column("workplace", sa.String(255)),
        ],
    )
    for name in ("cadre", "zone"):
        if name in added:
            op.create_index(f"ix_employees_{name}", "employees", [name])

    added = _add_missing(
        "trainings",
        [
            sa.Column(
                "category", sa.String(50), nullable=False, server_default="Technical/Functional"
            ),
            sa.Column("duration_days", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("location", sa.String(255), nullable=False, server_default=""),
            sa.Column("status", sa.String(20), nullable=False, server_default="Active"),
        ],
    )
    if "duration_days" in added:
        # Older trainings have no real duration or location. Keep them out of the
        # employee catalog until HR fills those in and activates them.
        op.execute("UPDATE trainings SET status = 'Archived'")

    tables = set(sa.inspect(op.get_bind()).get_table_names())

    if "employee_trainings" not in tables:
        op.create_table(
            "employee_trainings",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "organization_id", sa.Uuid(), sa.ForeignKey("organizations.id"), nullable=False
            ),
            sa.Column("employee_id", sa.Uuid(), sa.ForeignKey("employees.id"), nullable=False),
            sa.Column("training_id", sa.Uuid(), sa.ForeignKey("trainings.id"), nullable=False),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("selected_date", sa.Date(), nullable=False),
            sa.Column("start_date", sa.Date()),
            sa.Column("end_date", sa.Date()),
            sa.Column("completion_date", sa.Date()),
            sa.Column("days_credited", sa.Integer(), nullable=False),
            sa.Column("cycle_year", sa.String(9), nullable=False),
            sa.Column("cancel_reason", sa.Text()),
            sa.Column("updated_by", sa.Uuid(), sa.ForeignKey("users.id")),
            sa.Column(
                "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
            sa.Column(
                "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            ),
        )
        op.create_index("ix_employee_trainings_employee_id", "employee_trainings", ["employee_id"])
        op.create_index("ix_employee_trainings_training_id", "employee_trainings", ["training_id"])
        op.create_index(
            "ix_employee_trainings_org_cycle_status",
            "employee_trainings",
            ["organization_id", "cycle_year", "status"],
        )
        op.create_index(
            "uq_employee_trainings_open",
            "employee_trainings",
            ["employee_id", "training_id"],
            unique=True,
            postgresql_where=OPEN_ENROLLMENT,
            sqlite_where=OPEN_ENROLLMENT,
        )

    if "training_feedback" not in tables:
        op.create_table(
            "training_feedback",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column(
                "enrollment_id",
                sa.Uuid(),
                sa.ForeignKey("employee_trainings.id"),
                nullable=False,
                unique=True,
            ),
            sa.Column("rating", sa.SmallInteger(), nullable=False),
            sa.Column("comments", sa.Text()),
            sa.Column(
                "submitted_at",
                sa.DateTime(timezone=True),
                server_default=sa.func.now(),
                nullable=False,
            ),
            sa.CheckConstraint("rating BETWEEN 1 AND 5", name="ck_training_feedback_rating"),
        )

    if "otp_codes" not in tables:
        op.create_table(
            "otp_codes",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("code_hash", sa.String(64), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True)),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_otp_codes_user_id", "otp_codes", ["user_id"])


def downgrade() -> None:
    op.drop_table("otp_codes")
    op.drop_table("training_feedback")
    op.drop_table("employee_trainings")
    for name in ("status", "location", "duration_days", "category"):
        op.drop_column("trainings", name)
    op.drop_index("ix_employees_zone", table_name="employees")
    op.drop_index("ix_employees_cadre", table_name="employees")
    for name in ("workplace", "zone", "cadre"):
        op.drop_column("employees", name)
    op.drop_column("users", "is_activated")
