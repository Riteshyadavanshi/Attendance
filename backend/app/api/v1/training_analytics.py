from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy import func, select

from app.api.v1.training import enrollment_out
from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession, require_roles
from app.core.exceptions import ServiceUnavailableError
from app.core.rate_limit import rate_limiter
from app.core.roles import HR_ROLES
from app.models import Employee, TrainingEnrollment, TrainingFeedback
from app.schemas import APIResponse
from app.schemas.training import ReminderIn
from app.services.csv_utils import csv_response
from app.services.mailer import email_available, send_mails
from app.services.reminders import pending_reminders
from app.services.training import (
    analytics,
    audit,
    compliance_rows,
    cycle_for,
    enrollment_query,
    today_for,
)

router = APIRouter()
settings = get_settings()

HrUser = Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))]
Cycle = Annotated[str | None, Query(pattern=r"^20\d{2}-20\d{2}$")]


async def _cycle(db: DbSession, user: CurrentUser, cycle: str | None) -> str:
    return cycle or cycle_for(await today_for(db, user.organization_id))


@router.get("/filters")
async def filters(db: DbSession, user: HrUser):
    async def distinct(column) -> list[str]:
        result = await db.execute(
            select(column)
            .where(Employee.organization_id == user.organization_id, column.is_not(None))
            .distinct()
            .order_by(column)
        )
        return list(result.scalars())

    cycles = await db.execute(
        select(TrainingEnrollment.cycle_year)
        .where(TrainingEnrollment.organization_id == user.organization_id)
        .distinct()
    )
    current = await _cycle(db, user, None)
    return APIResponse(
        data={
            "cadres": await distinct(Employee.cadre),
            "zones": await distinct(Employee.zone),
            "cycles": sorted({current, *cycles.scalars()}, reverse=True),
            "current_cycle": current,
        }
    )


@router.get("/summary")
async def summary(
    db: DbSession,
    user: HrUser,
    cycle: Cycle = None,
    cadre: str | None = None,
    zone: str | None = None,
):
    cycle = await _cycle(db, user, cycle)
    return APIResponse(data=await analytics(db, user.organization_id, cycle, cadre, zone))


@router.get("/feedback")
async def feedback(
    db: DbSession,
    user: HrUser,
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=100),
    cadre: str | None = None,
    zone: str | None = None,
    search: str | None = Query(None, max_length=120),
):
    query = enrollment_query(
        user.organization_id, cadre=cadre, zone=zone, search=search, with_feedback=True
    )
    total = await db.scalar(
        select(func.count()).select_from(query.with_only_columns(TrainingEnrollment.id).subquery())
    )
    result = await db.execute(
        query.order_by(TrainingFeedback.submitted_at.desc(), TrainingFeedback.id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    return APIResponse(
        data={
            "items": [enrollment_out(i) for i in result.scalars()],
            "page": page,
            "limit": limit,
            "total": total,
            "has_more": page * limit < total,
        }
    )


@router.get("/export/compliance")
async def export_compliance(
    db: DbSession,
    user: HrUser,
    cycle: Cycle = None,
    cadre: str | None = None,
    zone: str | None = None,
):
    cycle = await _cycle(db, user, cycle)
    required = settings.training_required_days
    rows = await compliance_rows(db, user.organization_id, cycle, cadre, zone)
    return csv_response(
        f"compliance-{cycle}.csv",
        [
            "SAP ID", "Name", "Email", "Mobile", "Cadre", "Zone", "Workplace",
            "Days completed", "Days pending", "Status",
        ],
        (
            [
                e.employee_code, e.full_name, email, e.mobile, e.cadre, e.zone, e.workplace,
                days, max(0, required - days), "Compliant" if days >= required else "Pending",
            ]
            for e, email, days in rows
        ),
    )  # fmt: skip


@router.get("/export/enrollments")
async def export_enrollments(
    db: DbSession,
    user: HrUser,
    cycle: Cycle = None,
    cadre: str | None = None,
    zone: str | None = None,
):
    cycle = await _cycle(db, user, cycle)
    result = await db.execute(
        enrollment_query(user.organization_id, cycle=cycle, cadre=cadre, zone=zone).order_by(
            Employee.full_name, TrainingEnrollment.selected_date
        )
    )
    return csv_response(
        f"training-records-{cycle}.csv",
        [
            "SAP ID", "Name", "Cadre", "Zone", "Training", "Category", "Location", "Status",
            "Selected on", "Start date", "End date", "Completed on", "Days credited",
        ],
        (
            [
                i.employee.employee_code, i.employee.full_name, i.employee.cadre, i.employee.zone,
                i.training.title, i.training.category, i.training.location, i.status,
                i.selected_date, i.start_date, i.end_date, i.completion_date, i.days_credited,
            ]
            for i in result.scalars()
        ),
    )  # fmt: skip


@router.get("/export/feedback")
async def export_feedback(
    db: DbSession,
    user: HrUser,
    cadre: str | None = None,
    zone: str | None = None,
    search: str | None = Query(None, max_length=120),
):
    result = await db.execute(
        enrollment_query(
            user.organization_id, cadre=cadre, zone=zone, search=search, with_feedback=True
        ).order_by(TrainingFeedback.submitted_at.desc())
    )
    return csv_response(
        "training-feedback.csv",
        ["SAP ID", "Name", "Cadre", "Zone", "Training", "Rating", "Comments", "Submitted on"],
        (
            [
                i.employee.employee_code, i.employee.full_name, i.employee.cadre, i.employee.zone,
                i.training.title, i.feedback.rating, i.feedback.comments,
                i.feedback.submitted_at.date(),
            ]
            for i in result.scalars()
        ),
    )  # fmt: skip


@router.post("/reminders")
async def send_reminders(body: ReminderIn, db: DbSession, user: HrUser, tasks: BackgroundTasks):
    """Email everyone still below the required days, optionally for one cadre or zone."""
    if not email_available():
        raise ServiceUnavailableError("Email is not set up on the server yet.")
    await rate_limiter.enforce(f"reminders:{user.organization_id}", 5, 15 * 60)
    mails = await pending_reminders(db, user.organization_id, body.cadre, body.zone)
    audit(
        db, user.organization_id, user.id, "training.remind", "employees",
        count=len(mails), cadre=body.cadre, zone=body.zone,
    )  # fmt: skip
    tasks.add_task(send_mails, mails)
    return APIResponse(data={"queued": len(mails)})
