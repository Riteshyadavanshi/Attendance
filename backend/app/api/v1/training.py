from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile
from sqlalchemy import case, func, select

from app.core.config import get_settings
from app.core.deps import CurrentUser, CurrentUserDep, DbSession, require_roles
from app.core.exceptions import ForbiddenError
from app.core.roles import HR_ROLES
from app.models import Employee, FeedbackForm, Training, TrainingEnrollment, TrainingSession
from app.services.default_feedback_form import ensure_default_feedback_form
from app.schemas import APIResponse
from app.schemas.training import (
    AssignIn,
    CancelIn,
    CatalogTrainingOut,
    CompleteIn,
    ScheduleIn,
    TrainingFeedbackIn,
    TrainingFormFeedbackIn,
    TrainingIn,
    TrainingPatch,
)
from app.services.csv_utils import read_csv
from app.services.mailer import Mail, send_mails
from app.services.training import (
    OPEN_STATUSES,
    audit,
    cycle_for,
    enrollment_query,
    start_due_trainings,
    today_for,
    training_service,
)

router = APIRouter()
settings = get_settings()

HrUser = Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))]


def _require_employee(user: CurrentUser) -> UUID:
    if not user.employee_id:
        raise ForbiddenError("Employee profile required")
    return user.employee_id


def _iso(value: date | None) -> str | None:
    return value.isoformat() if value else None


def _feedback_out(item: TrainingEnrollment) -> dict | None:
    if not item.feedback:
        return None
    return {
        "rating": item.feedback.rating,
        "comments": item.feedback.comments,
        "submitted_at": _iso(item.feedback.submitted_at),
    }


def _my_enrollment_out(item: TrainingEnrollment) -> dict:
    """Location and dates open after selection; duration only after completion."""
    cancelled = item.status == "Cancelled"
    return {
        "id": str(item.id),
        "training_id": str(item.training_id),
        "title": item.training.title,
        "category": item.training.category,
        "description": item.training.description,
        "status": item.status,
        "selected_date": _iso(item.selected_date),
        "location": None if cancelled else item.training.location,
        "start_date": None if cancelled else _iso(item.start_date),
        "end_date": None if cancelled else _iso(item.end_date),
        "completion_date": _iso(item.completion_date),
        "days_credited": item.days_credited if item.status == "Completed" else None,
        "cycle_year": item.cycle_year,
        "cancel_reason": item.cancel_reason,
        "feedback": _feedback_out(item),
        "feedback_form_id": str(item.training.feedback_form_id)
        if item.training.feedback_form_id
        else None,
        "feedback_form_title": item.training.feedback_form.title
        if item.training.feedback_form
        else None,
    }


def enrollment_out(item: TrainingEnrollment) -> dict:
    employee, training = item.employee, item.training
    return {
        "id": str(item.id),
        "employee_id": str(employee.id),
        "sap_id": employee.employee_code,
        "employee_name": employee.full_name,
        "email": employee.user.email,
        "cadre": employee.cadre,
        "zone": employee.zone,
        "training_id": str(training.id),
        "title": training.title,
        "category": training.category,
        "duration_days": training.duration_days,
        "location": training.location,
        "status": item.status,
        "selected_date": _iso(item.selected_date),
        "start_date": _iso(item.start_date),
        "end_date": _iso(item.end_date),
        "completion_date": _iso(item.completion_date),
        "days_credited": item.days_credited,
        "cycle_year": item.cycle_year,
        "cancel_reason": item.cancel_reason,
        "feedback": _feedback_out(item),
    }


def _training_out(training: Training, open_count: int = 0, completed_count: int = 0) -> dict:
    return {
        "id": str(training.id),
        "title": training.title,
        "category": training.category,
        "description": training.description,
        "duration_days": training.duration_days,
        "location": training.location,
        "status": training.status,
        "created_at": _iso(training.created_at),
        "open_count": open_count,
        "completed_count": completed_count,
        "feedback_form_id": str(training.feedback_form_id) if training.feedback_form_id else None,
    }


async def _require_form(db: DbSession, org_id, form_id) -> None:
    if not form_id:
        return
    form = await db.get(FeedbackForm, form_id)
    if not form or form.organization_id != org_id:
        raise ForbiddenError("Choose a feedback form from this organisation.")


def _mail(item: TrainingEnrollment, subject: str, text: str) -> Mail:
    return Mail(
        to=item.employee.user.email,
        subject=f"{subject}: {item.training.title}",
        body=f"Dear {item.employee.full_name},\n\n{text}\n\nPortal: {settings.portal_url}\n",
    )


# --- Employee ----------------------------------------------------------------


@router.get("/catalog")
async def catalog(db: DbSession, user: CurrentUserDep):
    """Blind catalog. The same response for everyone, including HR users."""
    employee_id = _require_employee(user)
    cycle = cycle_for(await today_for(db, user.organization_id))
    trainings = await db.execute(
        select(Training)
        .where(Training.organization_id == user.organization_id, Training.status == "Active")
        .order_by(Training.title)
    )
    mine = await db.execute(
        select(TrainingEnrollment.training_id, TrainingEnrollment.status).where(
            TrainingEnrollment.employee_id == employee_id,
            TrainingEnrollment.status.in_(OPEN_STATUSES)
            | (
                (TrainingEnrollment.status == "Completed")
                & (TrainingEnrollment.cycle_year == cycle)
            ),
        )
    )
    my_status = {row.training_id: row.status for row in mine}
    return APIResponse(
        data=[
            CatalogTrainingOut(
                id=t.id,
                title=t.title,
                category=t.category,
                description=t.description,
                my_status=my_status.get(t.id),
            ).model_dump(mode="json")
            for t in trainings.scalars()
        ]
    )


@router.get("/my")
async def my_trainings(db: DbSession, user: CurrentUserDep):
    employee_id = _require_employee(user)
    items = await training_service.my_enrollments(db, user.organization_id, employee_id)
    progress = await training_service.progress(db, user.organization_id, employee_id)
    return APIResponse(
        data={
            "progress": progress,
            "max_open": settings.training_max_open_selections,
            "items": [_my_enrollment_out(i) for i in items],
        }
    )


@router.post("/{training_id}/enroll")
async def enroll(training_id: UUID, db: DbSession, user: CurrentUserDep):
    employee_id = _require_employee(user)
    item = await training_service.enroll(db, user.organization_id, employee_id, training_id)
    return APIResponse(
        data={
            "id": str(item.id),
            "title": item.training.title,
            "location": item.training.location,
            "status": item.status,
        },
        message="Training selected",
    )


@router.post("/enrollments/{enrollment_id}/feedback")
async def submit_feedback(
    enrollment_id: UUID, body: TrainingFeedbackIn, db: DbSession, user: CurrentUserDep
):
    await training_service.submit_feedback(
        db, _require_employee(user), enrollment_id, body.rating, body.comments
    )
    return APIResponse(message="Feedback submitted")


@router.get("/enrollments/{enrollment_id}/feedback-form")
async def get_training_feedback_form(
    enrollment_id: UUID, db: DbSession, user: CurrentUserDep
):
    hr = user.has_role(*HR_ROLES)
    packet = await training_service.get_feedback_packet(
        db,
        enrollment_id,
        org_id=user.organization_id,
        employee_id=user.employee_id,
        hr=hr,
    )
    return APIResponse(data=packet)


@router.post("/enrollments/{enrollment_id}/feedback-form")
async def submit_training_feedback_form(
    enrollment_id: UUID, body: TrainingFormFeedbackIn, db: DbSession, user: CurrentUserDep
):
    await training_service.submit_form_feedback(
        db, _require_employee(user), enrollment_id, body.answers
    )
    return APIResponse(message="Feedback submitted")


# --- HR: selections and completion -------------------------------------------


@router.get("/enrollments")
async def list_enrollments(
    db: DbSession,
    user: HrUser,
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=100),
    status: str | None = None,
    training_id: UUID | None = None,
    cadre: str | None = None,
    zone: str | None = None,
    search: str | None = Query(None, max_length=120),
):
    org_id = user.organization_id
    await start_due_trainings(db, org_id, await today_for(db, org_id))
    query = enrollment_query(
        org_id, status=status, training_id=training_id, cadre=cadre, zone=zone, search=search
    )
    total = await db.scalar(
        select(func.count()).select_from(query.with_only_columns(TrainingEnrollment.id).subquery())
    )
    result = await db.execute(
        query.order_by(TrainingEnrollment.created_at.desc(), TrainingEnrollment.id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    items = [enrollment_out(i) for i in result.scalars()]
    return APIResponse(
        data={
            "items": items,
            "page": page,
            "limit": limit,
            "total": total,
            "has_more": page * limit < total,
        }
    )


@router.post("/enrollments/assign")
async def assign_enrollment(body: AssignIn, db: DbSession, user: HrUser):
    employee = await db.get(Employee, body.employee_id)
    if not employee or employee.organization_id != user.organization_id:
        raise ForbiddenError("Employee not found")
    item = await training_service.enroll(
        db, user.organization_id, body.employee_id, body.training_id
    )
    audit(
        db,
        user.organization_id,
        user.id,
        "training.assign",
        "employee_trainings",
        id=str(item.id),
        employee_id=str(body.employee_id),
        training_id=str(body.training_id),
    )
    return APIResponse(
        data={"id": str(item.id), "status": item.status, "title": item.training.title},
        message="Training assigned",
    )


@router.post("/enrollments/schedule")
async def schedule_enrollments(
    body: ScheduleIn, db: DbSession, user: HrUser, tasks: BackgroundTasks
):
    done = await training_service.schedule(
        db, user.organization_id, user.id, body.ids, body.start_date, body.end_date
    )
    tasks.add_task(
        send_mails,
        [
            _mail(
                i,
                "Training dates",
                f"Your training is scheduled from {i.start_date:%d %b %Y} "
                f"to {i.end_date:%d %b %Y}.\nLocation: {i.training.location}",
            )
            for i in done
        ],
    )
    return APIResponse(data={"updated": len(done), "skipped": len(set(body.ids)) - len(done)})


def _completion_mails(done: list[TrainingEnrollment]) -> list[Mail]:
    return [
        _mail(
            i,
            "Training completed",
            f"{i.days_credited} day(s) have been added to your training record for "
            f"{i.cycle_year}.\nPlease sign in and share your feedback.",
        )
        for i in done
    ]


@router.post("/enrollments/complete")
async def complete_enrollments(
    body: CompleteIn, db: DbSession, user: HrUser, tasks: BackgroundTasks
):
    done, skipped = await training_service.complete(
        db, user.organization_id, user.id, {i: body.completion_date for i in body.ids}
    )
    tasks.add_task(send_mails, _completion_mails(done))
    return APIResponse(
        data={
            "updated": len(done),
            "skipped": len(set(body.ids)) - len(done),
            "reasons": sorted(set(skipped.values())),
        }
    )


@router.post("/enrollments/cancel")
async def cancel_enrollments(body: CancelIn, db: DbSession, user: HrUser):
    done = await training_service.cancel(db, user.organization_id, user.id, body.ids, body.reason)
    return APIResponse(data={"updated": len(done), "skipped": len(set(body.ids)) - len(done)})


@router.post("/enrollments/complete-csv")
async def complete_from_csv(
    db: DbSession,
    user: HrUser,
    tasks: BackgroundTasks,
    file: Annotated[UploadFile, File()],
    dry_run: bool = False,
):
    """Batch completion sheet: sap_id, training_title, completion_date (YYYY-MM-DD)."""
    rows = await read_csv(
        file,
        ("sap_id", "training_title", "completion_date"),
        {"employee_code": "sap_id", "title": "training_title", "training": "training_title"},
    )
    result = await db.execute(enrollment_query(user.organization_id, status="Open"))
    open_items = {
        (i.employee.employee_code.lower(), i.training.title.lower()): i for i in result.scalars()
    }
    today = await today_for(db, user.organization_id)

    dates: dict[UUID, date | None] = {}
    lines: dict[UUID, tuple[int, str]] = {}
    errors: list[dict] = []
    for line, row in enumerate(rows, start=2):
        if not any(row.values()):
            continue
        sap_id = row["sap_id"]
        item = open_items.get((sap_id.lower(), row["training_title"].lower()))
        message = None
        day = None
        try:
            day = date.fromisoformat(row["completion_date"])
        except ValueError:
            message = "completion_date must be in YYYY-MM-DD format"
        if not item:
            message = "No open selection for this SAP ID and training"
        elif item.id in dates:
            message = "This row is repeated in the file"
        elif day and day > today:
            message = "Completion date is in the future"
        elif day and item.start_date and day < item.start_date:
            message = "Completion date is before the training start date"
        if message:
            errors.append({"row": line, "sap_id": sap_id, "message": message})
        else:
            dates[item.id] = day
            lines[item.id] = (line, sap_id)

    completed = len(dates)
    if dates and not dry_run:
        done, skipped = await training_service.complete(
            db, user.organization_id, user.id, dates
        )
        completed = len(done)
        for item_id, reason in skipped.items():
            line, sap_id = lines[item_id]
            errors.append({"row": line, "sap_id": sap_id, "message": reason})
        tasks.add_task(send_mails, _completion_mails(done))
    return APIResponse(
        data={
            "dry_run": dry_run,
            "completed": completed,
            "error_count": len(errors),
            "errors": errors[:200],
        }
    )


# --- HR: catalog -------------------------------------------------------------


@router.get("")
async def list_trainings(db: DbSession, user: HrUser):
    """Full catalog including duration and location. HR only."""
    await ensure_default_feedback_form(db, user.organization_id, user.id)
    result = await db.execute(
        select(
            Training,
            func.sum(case((TrainingEnrollment.status.in_(OPEN_STATUSES), 1), else_=0)),
            func.sum(case((TrainingEnrollment.status == "Completed", 1), else_=0)),
        )
        .outerjoin(TrainingEnrollment, TrainingEnrollment.training_id == Training.id)
        .where(Training.organization_id == user.organization_id)
        .group_by(Training.id)
        .order_by(Training.status, Training.title)
    )
    return APIResponse(
        data=[_training_out(t, int(o or 0), int(c or 0)) for t, o, c in result.all()]
    )


@router.post("")
async def create_training(body: TrainingIn, db: DbSession, user: HrUser):
    payload = body.model_dump()
    if not payload.get("feedback_form_id"):
        default_form = await ensure_default_feedback_form(db, user.organization_id, user.id)
        payload["feedback_form_id"] = default_form.id
    await _require_form(db, user.organization_id, payload.get("feedback_form_id"))
    training = Training(
        organization_id=user.organization_id, created_by=user.id, **payload
    )
    db.add(training)
    await db.flush()
    await db.refresh(training)
    audit(db, user.organization_id, user.id, "training.create", "trainings", id=str(training.id))
    return APIResponse(data=_training_out(training), message="Training added")


@router.patch("/{training_id}")
async def update_training(training_id: UUID, body: TrainingPatch, db: DbSession, user: HrUser):
    training = await training_service.get(db, user.organization_id, training_id)
    changes = body.model_dump(exclude_unset=True)
    if "feedback_form_id" in changes:
        await _require_form(db, user.organization_id, changes["feedback_form_id"])
    for name, value in changes.items():
        # Description and the attached feedback form may be cleared.
        if value is not None or name in {"description", "feedback_form_id"}:
            setattr(training, name, value)
    audit(
        db, user.organization_id, user.id, "training.update", "trainings",
        id=str(training_id), changes=body.model_dump(exclude_unset=True, mode="json"),
    )  # fmt: skip
    await db.flush()
    return APIResponse(data=_training_out(training), message="Training updated")


@router.get("/{training_id}/sessions")
async def list_sessions(training_id: UUID, db: DbSession, user: HrUser):
    """HR only: session schedules would reveal the hidden duration."""
    await training_service.get(db, user.organization_id, training_id)
    result = await db.execute(
        select(TrainingSession).where(TrainingSession.training_id == training_id)
    )
    return APIResponse(
        data=[
            {"id": str(s.id), "scheduled_at": s.scheduled_at.isoformat(), "status": s.status}
            for s in result.scalars()
        ]
    )
