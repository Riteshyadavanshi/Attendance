"""Training rules: selection, scheduling, completion credit and yearly compliance."""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager, selectinload

from app.core.config import get_settings
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.models import (
    AttendanceRecord,
    AttendanceRule,
    AuditLog,
    Employee,
    FeedbackForm,
    FeedbackFormSubmission,
    Organization,
    Training,
    TrainingEnrollment,
    TrainingFeedback,
    User,
)
from app.services.timezone_utils import get_org_timezone, org_today

settings = get_settings()

CATEGORIES = ("Technical/Functional", "Behavioral")
OPEN_STATUSES = ("Selected", "In_Progress")
ON_TRAINING = "on_training"
DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5]
MAX_SCHEDULE_DAYS = 120


def cycle_for(day: date) -> str:
    """Financial year (April to March) containing the day, e.g. "2026-2027"."""
    start = day.year if day.month >= 4 else day.year - 1
    return f"{start}-{start + 1}"


def cycle_bounds(cycle: str) -> tuple[date, date]:
    start = int(cycle.split("-")[0])
    return date(start, 4, 1), date(start + 1, 3, 31)


def end_date_for(start: date, duration_days: int, working_days: list[int]) -> date:
    """Last day of a course that runs only on working days (Monday is 1)."""
    days = set(working_days) & set(range(1, 8)) or set(DEFAULT_WORKING_DAYS)
    current, remaining = start, duration_days
    while True:
        if current.isoweekday() in days:
            remaining -= 1
            if remaining <= 0:
                return current
        current += timedelta(days=1)


def audit(
    db: AsyncSession, org_id: UUID, user_id: UUID, action: str, resource: str, **details
) -> None:
    db.add(
        AuditLog(
            organization_id=org_id,
            user_id=user_id,
            action=action,
            resource_type=resource,
            metadata_=details,
        )
    )


async def today_for(db: AsyncSession, org_id: UUID) -> date:
    return org_today(await get_org_timezone(db, org_id))


async def working_days_for(db: AsyncSession, org_id: UUID) -> list[int]:
    days = await db.scalar(
        select(AttendanceRule.working_days).where(AttendanceRule.organization_id == org_id)
    )
    return days or DEFAULT_WORKING_DAYS


async def start_due_trainings(db: AsyncSession, org_id: UUID, today: date) -> None:
    """Move scheduled selections to In_Progress once their start date arrives."""
    await db.execute(
        update(TrainingEnrollment)
        .where(
            TrainingEnrollment.organization_id == org_id,
            TrainingEnrollment.status == "Selected",
            TrainingEnrollment.start_date <= today,
        )
        .values(status="In_Progress")
        .execution_options(synchronize_session=False)
    )


async def employees_on_training(db: AsyncSession, org_id: UUID, day: date) -> set[UUID]:
    result = await db.execute(
        select(TrainingEnrollment.employee_id)
        .where(
            TrainingEnrollment.organization_id == org_id,
            TrainingEnrollment.status != "Cancelled",
            TrainingEnrollment.start_date <= day,
            TrainingEnrollment.end_date >= day,
        )
        .distinct()
    )
    return set(result.scalars())


class TrainingService:
    async def get(self, db: AsyncSession, org_id: UUID, training_id: UUID) -> Training:
        training = await db.get(Training, training_id)
        if not training or training.organization_id != org_id:
            raise NotFoundError("Training")
        return training

    async def enroll(
        self, db: AsyncSession, org_id: UUID, employee_id: UUID, training_id: UUID
    ) -> TrainingEnrollment:
        training = await self.get(db, org_id, training_id)
        if training.status != "Active":
            raise NotFoundError("Training")

        # Lock the employee so parallel requests cannot pass the open-selection limit.
        await db.execute(select(Employee.id).where(Employee.id == employee_id).with_for_update())

        today = await today_for(db, org_id)
        cycle = cycle_for(today)
        result = await db.execute(
            select(TrainingEnrollment).where(
                TrainingEnrollment.employee_id == employee_id,
                or_(
                    TrainingEnrollment.status.in_(OPEN_STATUSES),
                    and_(
                        TrainingEnrollment.status == "Completed",
                        TrainingEnrollment.cycle_year == cycle,
                    ),
                ),
            )
        )
        current = result.scalars().all()
        for item in current:
            if item.training_id == training_id:
                raise ConflictError(
                    "You have already completed this training this year."
                    if item.status == "Completed"
                    else "You have already selected this training."
                )
        limit = settings.training_max_open_selections
        if sum(1 for item in current if item.status in OPEN_STATUSES) >= limit:
            raise ConflictError(
                f"You can have up to {limit} open trainings at a time. "
                "Complete one before selecting another."
            )

        enrollment = TrainingEnrollment(
            organization_id=org_id,
            employee_id=employee_id,
            training_id=training_id,
            status="Selected",
            selected_date=today,
            days_credited=0,
            cycle_year=cycle,
        )
        db.add(enrollment)
        try:
            await db.flush()
        except IntegrityError:
            raise ConflictError("You have already selected this training.") from None
        enrollment.training = training
        return enrollment

    async def my_enrollments(
        self, db: AsyncSession, org_id: UUID, employee_id: UUID
    ) -> list[TrainingEnrollment]:
        await start_due_trainings(db, org_id, await today_for(db, org_id))
        result = await db.execute(
            select(TrainingEnrollment)
            .options(
                selectinload(TrainingEnrollment.training).selectinload(Training.feedback_form),
                selectinload(TrainingEnrollment.feedback),
            )
            .where(TrainingEnrollment.employee_id == employee_id)
            .order_by(TrainingEnrollment.created_at.desc())
        )
        return list(result.scalars())

    async def progress(self, db: AsyncSession, org_id: UUID, employee_id: UUID) -> dict:
        cycle = cycle_for(await today_for(db, org_id))
        completed = await db.scalar(
            select(func.coalesce(func.sum(TrainingEnrollment.days_credited), 0)).where(
                TrainingEnrollment.employee_id == employee_id,
                TrainingEnrollment.status == "Completed",
                TrainingEnrollment.cycle_year == cycle,
            )
        )
        required = settings.training_required_days
        start, end = cycle_bounds(cycle)
        return {
            "cycle_year": cycle,
            "cycle_start": str(start),
            "cycle_end": str(end),
            "required_days": required,
            "completed_days": int(completed),
            "pending_days": max(0, required - int(completed)),
            "compliant": completed >= required,
        }

    async def submit_feedback(
        self,
        db: AsyncSession,
        employee_id: UUID,
        enrollment_id: UUID,
        rating: int,
        comments: str | None,
    ) -> None:
        enrollment = await db.scalar(
            select(TrainingEnrollment)
            .options(
                selectinload(TrainingEnrollment.training),
                selectinload(TrainingEnrollment.feedback),
            )
            .where(
                TrainingEnrollment.id == enrollment_id,
                TrainingEnrollment.employee_id == employee_id,
            )
        )
        if not enrollment:
            raise NotFoundError("Training record")
        if enrollment.status != "Completed":
            raise ForbiddenError("Feedback opens after HR marks the training as completed.")
        if enrollment.training.feedback_form_id:
            raise ForbiddenError("Fill the feedback form attached to this training.")
        if enrollment.feedback:
            raise ConflictError("You have already submitted feedback for this training.")
        db.add(
            TrainingFeedback(
                enrollment_id=enrollment_id,
                rating=rating,
                comments=(comments or "").strip() or None,
            )
        )
        try:
            await db.flush()
        except IntegrityError:
            raise ConflictError(
                "You have already submitted feedback for this training."
            ) from None

    async def get_feedback_form(
        self, db: AsyncSession, employee_id: UUID, enrollment_id: UUID
    ) -> tuple[TrainingEnrollment, FeedbackForm]:
        enrollment = await db.scalar(
            select(TrainingEnrollment)
            .options(
                selectinload(TrainingEnrollment.training).selectinload(Training.feedback_form),
                selectinload(TrainingEnrollment.employee),
                selectinload(TrainingEnrollment.feedback),
            )
            .where(
                TrainingEnrollment.id == enrollment_id,
                TrainingEnrollment.employee_id == employee_id,
            )
        )
        if not enrollment:
            raise NotFoundError("Training record")
        if enrollment.status != "Completed":
            raise ForbiddenError("Feedback opens after HR marks the training as completed.")
        form = enrollment.training.feedback_form
        if not form:
            raise NotFoundError("Feedback form")
        return enrollment, form

    async def get_feedback_packet(
        self,
        db: AsyncSession,
        enrollment_id: UUID,
        *,
        org_id: UUID,
        employee_id: UUID | None = None,
        hr: bool = False,
    ) -> dict:
        query = (
            select(TrainingEnrollment)
            .options(
                selectinload(TrainingEnrollment.training).selectinload(Training.feedback_form),
                selectinload(TrainingEnrollment.employee),
                selectinload(TrainingEnrollment.feedback),
            )
            .where(
                TrainingEnrollment.id == enrollment_id,
                TrainingEnrollment.organization_id == org_id,
            )
        )
        if not hr:
            if not employee_id:
                raise ForbiddenError("Employee profile required")
            query = query.where(TrainingEnrollment.employee_id == employee_id)
        enrollment = await db.scalar(query)
        if not enrollment:
            raise NotFoundError("Training record")
        if not hr and enrollment.status != "Completed":
            raise ForbiddenError("Feedback opens after HR marks the training as completed.")
        form = enrollment.training.feedback_form
        if not form:
            raise NotFoundError("Feedback form")

        submission = await db.scalar(
            select(FeedbackFormSubmission).where(
                FeedbackFormSubmission.enrollment_id == enrollment.id
            )
        )
        org = await db.get(Organization, org_id)
        employee = enrollment.employee
        training = enrollment.training
        return {
            "enrollment_id": str(enrollment.id),
            "training_title": training.title,
            "location": training.location,
            "duration_days": training.duration_days,
            "start_date": enrollment.start_date.isoformat() if enrollment.start_date else None,
            "end_date": enrollment.end_date.isoformat() if enrollment.end_date else None,
            "employee_code": employee.employee_code if employee else None,
            "employee_name": employee.full_name if employee else None,
            "organization_name": org.name if org else None,
            "already_submitted": enrollment.feedback is not None or submission is not None,
            "answers": submission.answers if submission else {},
            "id": str(form.id),
            "title": form.title,
            "description": form.description,
            "questions": form.questions,
            "is_default": bool(form.is_default),
        }

    async def submit_form_feedback(
        self,
        db: AsyncSession,
        employee_id: UUID,
        enrollment_id: UUID,
        answers: dict,
    ) -> None:
        enrollment, form = await self.get_feedback_form(db, employee_id, enrollment_id)
        if enrollment.feedback:
            raise ConflictError("You have already submitted feedback for this training.")

        for question in form.questions or []:
            if question.get("required") and answers.get(question["id"]) in (None, ""):
                raise ForbiddenError(f"Answer required: {question.get('label', question['id'])}")

        rating = 5
        comments = None
        preferred_rating = answers.get("b_overall")
        if isinstance(preferred_rating, (int, float)):
            rating = max(1, min(5, int(preferred_rating)))
        else:
            for question in form.questions or []:
                value = answers.get(question["id"])
                if question.get("type") == "rating" and isinstance(value, (int, float)):
                    rating = max(1, min(5, int(value)))
                    break
        preferred_comment = answers.get("q3")
        if preferred_comment:
            comments = str(preferred_comment).strip() or None
        else:
            for question in form.questions or []:
                value = answers.get(question["id"])
                if question.get("type") == "text" and value:
                    comments = str(value).strip() or None
                    break

        db.add(
            FeedbackFormSubmission(
                form_id=form.id,
                employee_id=employee_id,
                enrollment_id=enrollment_id,
                answers=answers,
            )
        )
        db.add(
            TrainingFeedback(
                enrollment_id=enrollment_id,
                rating=rating,
                comments=comments,
            )
        )
        try:
            await db.flush()
        except IntegrityError:
            raise ConflictError(
                "You have already submitted feedback for this training."
            ) from None

    async def load_enrollments(
        self, db: AsyncSession, org_id: UUID, ids: Iterable[UUID]
    ) -> list[TrainingEnrollment]:
        result = await db.execute(
            select(TrainingEnrollment)
            .options(
                selectinload(TrainingEnrollment.training),
                selectinload(TrainingEnrollment.employee).selectinload(Employee.user),
            )
            .where(
                TrainingEnrollment.organization_id == org_id,
                TrainingEnrollment.id.in_(set(ids)),
            )
            .with_for_update(of=TrainingEnrollment)
        )
        items = list(result.scalars())
        if not items:
            raise NotFoundError("Training record")
        return items

    async def schedule(
        self,
        db: AsyncSession,
        org_id: UUID,
        user_id: UUID,
        ids: list[UUID],
        start: date,
        end: date | None,
    ) -> list[TrainingEnrollment]:
        if end and end < start:
            raise BadRequestError("The end date is before the start date.")
        if end and (end - start).days > MAX_SCHEDULE_DAYS:
            raise BadRequestError("The training period is too long. Check the dates.")
        today = await today_for(db, org_id)
        if abs((start - today).days) > 366:
            raise BadRequestError("The start date must be within one year of today.")
        working_days = await working_days_for(db, org_id)

        done = []
        for item in await self.load_enrollments(db, org_id, ids):
            if item.status not in OPEN_STATUSES:
                continue
            item.start_date = start
            item.end_date = end or end_date_for(start, item.training.duration_days, working_days)
            item.status = "In_Progress" if start <= today else "Selected"
            item.updated_by = user_id
            done.append(item)
        audit(
            db, org_id, user_id, "training.schedule", "employee_trainings",
            ids=[str(i.id) for i in done], start_date=str(start),
        )  # fmt: skip
        await db.flush()
        return done

    async def complete(
        self,
        db: AsyncSession,
        org_id: UUID,
        user_id: UUID,
        dates: dict[UUID, date | None],
    ) -> tuple[list[TrainingEnrollment], dict[UUID, str]]:
        """Complete open records and credit their days. Returns (completed, skipped)."""
        today = await today_for(db, org_id)
        done: list[TrainingEnrollment] = []
        skipped: dict[UUID, str] = {}
        for item in await self.load_enrollments(db, org_id, dates):
            day = dates[item.id]
            if day is None:
                day = item.end_date if item.end_date and item.end_date <= today else today
            if item.status not in OPEN_STATUSES:
                skipped[item.id] = f"Already {item.status.lower()}"
            elif day > today:
                skipped[item.id] = "Completion date is in the future"
            elif item.start_date and day < item.start_date:
                skipped[item.id] = "Completion date is before the training start date"
            else:
                item.status = "Completed"
                item.completion_date = day
                item.days_credited = item.training.duration_days
                item.cycle_year = cycle_for(day)
                item.updated_by = user_id
                done.append(item)
        if done:
            await self._record_attendance(db, org_id, done)
            audit(
                db, org_id, user_id, "training.complete", "employee_trainings",
                ids=[str(i.id) for i in done],
            )  # fmt: skip
        await db.flush()
        return done, skipped

    async def cancel(
        self, db: AsyncSession, org_id: UUID, user_id: UUID, ids: list[UUID], reason: str
    ) -> list[TrainingEnrollment]:
        """Cancel selections. Also undoes a completion that was marked by mistake."""
        done = []
        for item in await self.load_enrollments(db, org_id, ids):
            if item.status == "Cancelled":
                continue
            if item.status == "Completed" and item.start_date and item.end_date:
                await self._remove_attendance(db, item)
            item.status = "Cancelled"
            item.days_credited = 0
            item.completion_date = None
            item.cancel_reason = reason
            item.updated_by = user_id
            done.append(item)
        audit(
            db, org_id, user_id, "training.cancel", "employee_trainings",
            ids=[str(i.id) for i in done], reason=reason,
        )  # fmt: skip
        await db.flush()
        return done

    async def _record_attendance(
        self, db: AsyncSession, org_id: UUID, items: list[TrainingEnrollment]
    ) -> None:
        """Write "On training" into attendance history for each training working day."""
        scheduled = [i for i in items if i.start_date and i.end_date]
        if not scheduled:
            return
        working_days = await working_days_for(db, org_id)
        existing_rows = await db.execute(
            select(AttendanceRecord.employee_id, AttendanceRecord.date).where(
                AttendanceRecord.employee_id.in_({i.employee_id for i in scheduled}),
                AttendanceRecord.date >= min(i.start_date for i in scheduled),
                AttendanceRecord.date <= max(i.end_date for i in scheduled),
            )
        )
        existing = {(row.employee_id, row.date) for row in existing_rows}
        for item in scheduled:
            day = item.start_date
            while day <= min(item.end_date, item.completion_date):
                key = (item.employee_id, day)
                if day.isoweekday() in working_days and key not in existing:
                    existing.add(key)
                    db.add(
                        AttendanceRecord(
                            organization_id=org_id,
                            employee_id=item.employee_id,
                            date=day,
                            status=ON_TRAINING,
                        )
                    )
                day += timedelta(days=1)

    async def _remove_attendance(self, db: AsyncSession, item: TrainingEnrollment) -> None:
        result = await db.execute(
            select(AttendanceRecord).where(
                AttendanceRecord.employee_id == item.employee_id,
                AttendanceRecord.date.between(item.start_date, item.end_date),
                AttendanceRecord.status == ON_TRAINING,
                AttendanceRecord.check_in_at.is_(None),
            )
        )
        for record in result.scalars():
            await db.delete(record)


# --- Reports -----------------------------------------------------------------


def _employee_filters(org_id: UUID, cadre: str | None, zone: str | None) -> list:
    filters = [Employee.organization_id == org_id, Employee.is_active.is_(True)]
    if cadre:
        filters.append(Employee.cadre == cadre)
    if zone:
        filters.append(Employee.zone == zone)
    return filters


def _credited_days(org_id: UUID, cycle: str):
    return (
        select(
            TrainingEnrollment.employee_id,
            func.sum(TrainingEnrollment.days_credited).label("days"),
        )
        .where(
            TrainingEnrollment.organization_id == org_id,
            TrainingEnrollment.status == "Completed",
            TrainingEnrollment.cycle_year == cycle,
        )
        .group_by(TrainingEnrollment.employee_id)
        .subquery()
    )


async def compliance_rows(
    db: AsyncSession, org_id: UUID, cycle: str, cadre: str | None = None, zone: str | None = None
) -> list[tuple[Employee, str, int]]:
    credited = _credited_days(org_id, cycle)
    result = await db.execute(
        select(Employee, User.email, func.coalesce(credited.c.days, 0))
        .join(User, User.id == Employee.user_id)
        .outerjoin(credited, credited.c.employee_id == Employee.id)
        .where(*_employee_filters(org_id, cadre, zone))
        .order_by(Employee.full_name)
    )
    return [(employee, email, int(days)) for employee, email, days in result.all()]


async def analytics(
    db: AsyncSession, org_id: UUID, cycle: str, cadre: str | None, zone: str | None
) -> dict:
    required = settings.training_required_days
    credited = _credited_days(org_id, cycle)
    days = func.coalesce(credited.c.days, 0)
    filters = _employee_filters(org_id, cadre, zone)

    result = await db.execute(
        select(
            Employee.cadre,
            Employee.zone,
            func.count(Employee.id),
            func.sum(case((days >= required, 1), else_=0)),
            func.sum(days),
        )
        .outerjoin(credited, credited.c.employee_id == Employee.id)
        .where(*filters)
        .group_by(Employee.cadre, Employee.zone)
    )
    by_cadre: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    by_zone: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    totals = [0, 0, 0]
    for row_cadre, row_zone, *values in result.all():
        for bucket in (
            by_cadre[row_cadre or "Not set"],
            by_zone[row_zone or "Not set"],
            totals,
        ):
            for index, value in enumerate(values):
                bucket[index] += int(value or 0)

    def groups(source: dict[str, list[int]]) -> list[dict]:
        return [
            {
                "name": name,
                "total": total,
                "compliant": compliant,
                "pending": total - compliant,
                "rate": round(100 * compliant / total, 1),
                "average_days": round(credited_days / total, 2),
            }
            for name, (total, compliant, credited_days) in sorted(source.items())
        ]

    in_scope = [
        TrainingEnrollment.organization_id == org_id,
        TrainingEnrollment.cycle_year == cycle,
        TrainingEnrollment.status != "Cancelled",
        *filters,
    ]
    is_completed = case((TrainingEnrollment.status == "Completed", 1), else_=0)
    popularity = await db.execute(
        select(
            Training.title,
            Training.category,
            func.count(TrainingEnrollment.id).label("selected"),
            func.sum(is_completed),
            func.avg(TrainingFeedback.rating),
        )
        .select_from(TrainingEnrollment)
        .join(Training, Training.id == TrainingEnrollment.training_id)
        .join(Employee, Employee.id == TrainingEnrollment.employee_id)
        .outerjoin(TrainingFeedback, TrainingFeedback.enrollment_id == TrainingEnrollment.id)
        .where(*in_scope)
        .group_by(Training.id, Training.title, Training.category)
        .order_by(func.count(TrainingEnrollment.id).desc(), Training.title)
        .limit(10)
    )
    completed, courses, average_rating, ratings = (
        await db.execute(
            select(
                func.count(TrainingEnrollment.id),
                func.count(TrainingEnrollment.training_id.distinct()),
                func.avg(TrainingFeedback.rating),
                func.count(TrainingFeedback.id),
            )
            .select_from(TrainingEnrollment)
            .join(Employee, Employee.id == TrainingEnrollment.employee_id)
            .outerjoin(TrainingFeedback, TrainingFeedback.enrollment_id == TrainingEnrollment.id)
            .where(*in_scope, TrainingEnrollment.status == "Completed")
        )
    ).one()

    total, compliant, _ = totals
    return {
        "cycle_year": cycle,
        "required_days": required,
        "total_employees": total,
        "compliant_employees": compliant,
        "compliance_rate": round(100 * compliant / total, 1) if total else 0,
        "completed_trainings": completed,
        "courses_conducted": courses,
        "average_rating": round(float(average_rating), 2) if average_rating is not None else None,
        "rating_count": ratings,
        "by_cadre": groups(by_cadre),
        "by_zone": groups(by_zone),
        "popularity": [
            {
                "title": title,
                "category": category,
                "selected": selected,
                "completed": int(done or 0),
                "average_rating": round(float(rating), 2) if rating is not None else None,
            }
            for title, category, selected, done, rating in popularity.all()
        ],
    }


def enrollment_query(
    org_id: UUID,
    *,
    status: str | None = None,
    training_id: UUID | None = None,
    employee_id: UUID | None = None,
    cadre: str | None = None,
    zone: str | None = None,
    cycle: str | None = None,
    search: str | None = None,
    with_feedback: bool = False,
):
    query = (
        select(TrainingEnrollment)
        .join(TrainingEnrollment.employee)
        .join(Employee.user)
        .join(TrainingEnrollment.training)
        .outerjoin(TrainingEnrollment.feedback)
        .options(
            contains_eager(TrainingEnrollment.employee).contains_eager(Employee.user),
            contains_eager(TrainingEnrollment.training),
            contains_eager(TrainingEnrollment.feedback),
        )
        .where(TrainingEnrollment.organization_id == org_id)
    )
    if status == "Open":
        query = query.where(TrainingEnrollment.status.in_(OPEN_STATUSES))
    elif status:
        query = query.where(TrainingEnrollment.status == status)
    if training_id:
        query = query.where(TrainingEnrollment.training_id == training_id)
    if employee_id:
        query = query.where(TrainingEnrollment.employee_id == employee_id)
    if cadre:
        query = query.where(Employee.cadre == cadre)
    if zone:
        query = query.where(Employee.zone == zone)
    if cycle:
        query = query.where(TrainingEnrollment.cycle_year == cycle)
    if with_feedback:
        query = query.where(
            TrainingFeedback.id.is_not(None), TrainingEnrollment.status == "Completed"
        )
    if term := (search or "").strip():
        query = query.where(
            or_(
                Employee.full_name.icontains(term, autoescape=True),
                Employee.employee_code.icontains(term, autoescape=True),
                User.email.icontains(term, autoescape=True),
                Training.title.icontains(term, autoescape=True),
            )
        )
    return query


training_service = TrainingService()
