"""attach feedback forms to trainings

Revision ID: 0003_training_feedback_forms
Revises: 0002_training_portal
Create Date: 2026-12-30
"""

import sqlalchemy as sa
from alembic import op

revision = "0003_training_feedback_forms"
down_revision = "0002_training_portal"
branch_labels = None
depends_on = None


def _columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def _unique_names(table: str) -> set[str]:
    inspector = sa.inspect(op.get_bind())
    names = {c["name"] for c in inspector.get_unique_constraints(table) if c.get("name")}
    names.update(i["name"] for i in inspector.get_indexes(table) if i.get("unique") and i.get("name"))
    return names


def _add_fk(name: str, source: str, target: str, cols: list[str], referred: list[str]) -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        return
    op.create_foreign_key(name, source, target, cols, referred)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())

    if "trainings" in tables and "feedback_form_id" not in _columns("trainings"):
        op.add_column("trainings", sa.Column("feedback_form_id", sa.Uuid(), nullable=True))
        _add_fk(
            "fk_trainings_feedback_form_id",
            "trainings",
            "feedback_forms",
            ["feedback_form_id"],
            ["id"],
        )
    elif "trainings" in tables and "feedback_form_id" in _columns("trainings"):
        fks = {fk.get("name") for fk in inspector.get_foreign_keys("trainings")}
        if "fk_trainings_feedback_form_id" not in fks:
            _add_fk(
                "fk_trainings_feedback_form_id",
                "trainings",
                "feedback_forms",
                ["feedback_form_id"],
                ["id"],
            )

    if "feedback_form_submissions" in tables:
        cols = _columns("feedback_form_submissions")
        bind = op.get_bind()
        if bind.dialect.name == "sqlite":
            # SQLite cannot drop the unnamed UNIQUE(form_id, employee_id) in place.
            op.execute("PRAGMA foreign_keys=OFF")
            op.execute(
                """
                CREATE TABLE feedback_form_submissions_new (
                    id CHAR(32) NOT NULL,
                    form_id CHAR(32) NOT NULL,
                    employee_id CHAR(32) NOT NULL,
                    enrollment_id CHAR(32),
                    answers JSON NOT NULL,
                    submitted_at DATETIME DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
                    PRIMARY KEY (id),
                    FOREIGN KEY(form_id) REFERENCES feedback_forms (id),
                    FOREIGN KEY(employee_id) REFERENCES employees (id),
                    FOREIGN KEY(enrollment_id) REFERENCES employee_trainings (id)
                )
                """
            )
            if "enrollment_id" in cols:
                op.execute(
                    """
                    INSERT INTO feedback_form_submissions_new
                    (id, form_id, employee_id, enrollment_id, answers, submitted_at)
                    SELECT id, form_id, employee_id, enrollment_id, answers, submitted_at
                    FROM feedback_form_submissions
                    """
                )
            else:
                op.execute(
                    """
                    INSERT INTO feedback_form_submissions_new
                    (id, form_id, employee_id, answers, submitted_at)
                    SELECT id, form_id, employee_id, answers, submitted_at
                    FROM feedback_form_submissions
                    """
                )
            op.execute("DROP TABLE feedback_form_submissions")
            op.execute("ALTER TABLE feedback_form_submissions_new RENAME TO feedback_form_submissions")
            op.create_index("ix_feedback_form_submissions_form_id", "feedback_form_submissions", ["form_id"])
            op.create_index(
                "ix_feedback_form_submissions_employee_id", "feedback_form_submissions", ["employee_id"]
            )
            op.create_index(
                "ix_feedback_form_submissions_enrollment_id",
                "feedback_form_submissions",
                ["enrollment_id"],
            )
        else:
            if "enrollment_id" not in cols:
                op.add_column(
                    "feedback_form_submissions",
                    sa.Column("enrollment_id", sa.Uuid(), nullable=True),
                )
                _add_fk(
                    "fk_feedback_form_submissions_enrollment_id",
                    "feedback_form_submissions",
                    "employee_trainings",
                    ["enrollment_id"],
                    ["id"],
                )
            uniques = _unique_names("feedback_form_submissions")
            # Old rule: one submission per employee per form. Training feedback needs
            # one submission per completed enrollment, even if two courses share a form.
            for name in uniques:
                if name and "form_id" in name and "employee" in name:
                    op.drop_constraint(name, "feedback_form_submissions", type_="unique")
        if "uq_feedback_form_submissions_enrollment" not in _unique_names("feedback_form_submissions"):
            op.create_index(
                "uq_feedback_form_submissions_enrollment",
                "feedback_form_submissions",
                ["enrollment_id"],
                unique=True,
                postgresql_where=sa.text("enrollment_id IS NOT NULL"),
                sqlite_where=sa.text("enrollment_id IS NOT NULL"),
            )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "feedback_form_submissions" in tables:
        op.drop_index(
            "uq_feedback_form_submissions_enrollment",
            table_name="feedback_form_submissions",
        )
        if "enrollment_id" in _columns("feedback_form_submissions"):
            op.drop_constraint(
                "fk_feedback_form_submissions_enrollment_id",
                "feedback_form_submissions",
                type_="foreignkey",
            )
            op.drop_column("feedback_form_submissions", "enrollment_id")
        op.create_unique_constraint(
            "feedback_form_submissions_form_id_employee_id_key",
            "feedback_form_submissions",
            ["form_id", "employee_id"],
        )
    if "trainings" in tables and "feedback_form_id" in _columns("trainings"):
        op.drop_constraint("fk_trainings_feedback_form_id", "trainings", type_="foreignkey")
        op.drop_column("trainings", "feedback_form_id")
