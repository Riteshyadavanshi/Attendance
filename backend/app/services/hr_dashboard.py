"""Numbers and decision cues for the HR dashboard."""

from collections import defaultdict
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AttendanceRecord,
    AttendanceRule,
    Employee,
    LeaveRequest,
    TrainingEnrollment,
    TrainingFeedback,
    User,
)
from app.services.training import (
    OPEN_STATUSES,
    analytics,
    compliance_rows,
    cycle_for,
    employees_on_training,
    today_for,
    working_days_for,
)

TREND_DAYS = 14


def _decision(priority: str, title: str, detail: str, href: str) -> dict:
    return {"priority": priority, "title": title, "detail": detail, "href": href}


async def _working_trend_days(db: AsyncSession, org_id: UUID, today: date) -> list[date]:
    working = set(await working_days_for(db, org_id)) or {1, 2, 3, 4, 5}
    days: list[date] = []
    cursor = today
    while len(days) < TREND_DAYS:
        if cursor.isoweekday() in working:
            days.append(cursor)
        cursor -= timedelta(days=1)
    days.reverse()
    return days


async def hr_dashboard(db: AsyncSession, org_id: UUID) -> dict:
    today = await today_for(db, org_id)
    cycle = cycle_for(today)
    employees = (
        await db.execute(
            select(Employee, User.is_activated)
            .join(User, User.id == Employee.user_id)
            .where(Employee.organization_id == org_id, Employee.is_active.is_(True))
        )
    ).all()
    total = len(employees)
    unactivated = sum(1 for _, activated in employees if not activated)

    trend_days = await _working_trend_days(db, org_id, today)
    records = (
        await db.execute(
            select(AttendanceRecord).where(
                AttendanceRecord.organization_id == org_id,
                AttendanceRecord.date.in_(trend_days),
            )
        )
    ).scalars().all()
    by_day: dict[date, list[AttendanceRecord]] = defaultdict(list)
    for record in records:
        by_day[record.date].append(record)

    trend = []
    for day in trend_days:
        rows = by_day.get(day, [])
        checked_in = {row.employee_id for row in rows if row.check_in_at}
        present = len(checked_in)
        on_training = len(await employees_on_training(db, org_id, day) - checked_in)
        trend.append(
            {
                "date": day.isoformat(),
                "present": present,
                "on_training": on_training,
                "absent": max(0, total - present - on_training),
                "late": sum(1 for row in rows if row.status == "late"),
                "half_day": sum(1 for row in rows if row.status == "half_day"),
            }
        )

    today_records = (
        await db.execute(
            select(AttendanceRecord).where(
                AttendanceRecord.organization_id == org_id,
                AttendanceRecord.date == today,
            )
        )
    ).scalars().all()
    checked_in = {row.employee_id for row in today_records if row.check_in_at}
    present = len(checked_in)
    on_training = len(await employees_on_training(db, org_id, today) - checked_in)
    today_row = {
        "present": present,
        "on_training": on_training,
        "absent": max(0, total - present - on_training),
        "late": sum(1 for row in today_records if row.status == "late"),
        "half_day": sum(1 for row in today_records if row.status == "half_day"),
    }

    leave_rows = (
        await db.execute(
            select(LeaveRequest.status, func.count(LeaveRequest.id))
            .where(LeaveRequest.organization_id == org_id)
            .group_by(LeaveRequest.status)
        )
    ).all()
    leave = {status: int(count) for status, count in leave_rows}
    pending_leave = leave.get("pending", 0)

    training = await analytics(db, org_id, cycle, None, None)
    credited = await compliance_rows(db, org_id, cycle)
    required = training["required_days"]
    distribution = [{"days": str(day), "employees": 0} for day in range(required)]
    distribution.append({"days": f"{required}+", "employees": 0})
    below = 0
    for _, _, days in credited:
        if days < required:
            below += 1
            distribution[days]["employees"] += 1
        else:
            distribution[-1]["employees"] += 1

    open_rows = (
        await db.execute(
            select(
                func.count(TrainingEnrollment.id),
                func.sum(case((TrainingEnrollment.start_date.is_(None), 1), else_=0)),
            ).where(
                TrainingEnrollment.organization_id == org_id,
                TrainingEnrollment.status.in_(OPEN_STATUSES),
            )
        )
    ).one()
    open_selections = int(open_rows[0] or 0)
    unscheduled = int(open_rows[1] or 0)

    feedback_pending = int(
        await db.scalar(
            select(func.count(TrainingEnrollment.id))
            .outerjoin(TrainingFeedback, TrainingFeedback.enrollment_id == TrainingEnrollment.id)
            .where(
                TrainingEnrollment.organization_id == org_id,
                TrainingEnrollment.status == "Completed",
                TrainingEnrollment.cycle_year == cycle,
                TrainingFeedback.id.is_(None),
            )
        )
        or 0
    )

    late_leaders = (
        await db.execute(
            select(Employee.full_name, Employee.employee_code, func.count(AttendanceRecord.id))
            .join(AttendanceRecord, AttendanceRecord.employee_id == Employee.id)
            .where(
                AttendanceRecord.organization_id == org_id,
                AttendanceRecord.status == "late",
                Employee.is_active.is_(True),
            )
            .group_by(Employee.id, Employee.full_name, Employee.employee_code)
            .order_by(func.count(AttendanceRecord.id).desc(), Employee.full_name)
            .limit(6)
        )
    ).all()

    weakest_zone = min(training["by_zone"], key=lambda row: (row["rate"], -row["pending"]), default=None)
    weakest_cadre = min(training["by_cadre"], key=lambda row: (row["rate"], -row["pending"]), default=None)

    decisions = []
    if today_row["absent"]:
        decisions.append(
            _decision(
                "high",
                f"{today_row['absent']} absent today",
                "These employees have not checked in and are not on a scheduled training day.",
                "/hr/employees",
            )
        )
    if today_row["late"]:
        decisions.append(
            _decision(
                "medium",
                f"{today_row['late']} late today",
                "Review late arrivals and whether the office start time needs follow-up.",
                "/hr/late-today",
            )
        )
    if below:
        decisions.append(
            _decision(
                "high",
                f"{below} employees below {required} training days",
                f"Financial year {cycle}. Chase pending staff before 31 March.",
                "/hr/training/reports",
            )
        )
    if weakest_zone and weakest_zone["pending"]:
        decisions.append(
            _decision(
                "high",
                f"{weakest_zone['name']} is the weakest zone",
                f"{weakest_zone['rate']}% compliant, {weakest_zone['pending']} still pending.",
                "/hr/training/reports",
            )
        )
    if weakest_cadre and weakest_cadre["pending"]:
        decisions.append(
            _decision(
                "medium",
                f"{weakest_cadre['name']} cadre needs training follow-up",
                f"{weakest_cadre['rate']}% compliant, average {weakest_cadre['average_days']} days.",
                "/hr/training/reports",
            )
        )
    if unscheduled:
        decisions.append(
            _decision(
                "medium",
                f"{unscheduled} selections have no dates",
                "Set start dates so those days count as On Training, not absent.",
                "/hr/training/selections",
            )
        )
    if pending_leave:
        decisions.append(
            _decision(
                "medium",
                f"{pending_leave} leave requests waiting",
                "Approve or reject them so attendance planning stays current.",
                "/hr/leave",
            )
        )
    if unactivated:
        decisions.append(
            _decision(
                "low",
                f"{unactivated} accounts not activated",
                "These employees cannot sign in or select training yet.",
                "/hr/employees",
            )
        )
    if feedback_pending:
        decisions.append(
            _decision(
                "low",
                f"{feedback_pending} completed trainings have no feedback",
                "Feedback stays locked until the employee submits it after completion.",
                "/hr/training/feedback",
            )
        )

    rules = await db.scalar(select(AttendanceRule).where(AttendanceRule.organization_id == org_id))
    return {
        "date": today.isoformat(),
        "cycle_year": cycle,
        "required_days": required,
        "today": {
            "total_employees": total,
            "present": today_row["present"],
            "on_training": today_row["on_training"],
            "absent": today_row["absent"],
            "late": today_row["late"],
            "half_day": today_row["half_day"],
            "attendance_rate": round(100 * (today_row["present"] + today_row["on_training"]) / total, 1)
            if total
            else 0,
        },
        "attendance_trend": trend,
        "training": training,
        "days_distribution": distribution,
        "leave": {
            "pending": pending_leave,
            "approved": leave.get("approved", 0),
            "rejected": leave.get("rejected", 0),
        },
        "open_selections": open_selections,
        "unscheduled": unscheduled,
        "unactivated": unactivated,
        "feedback_pending": feedback_pending,
        "late_leaders": [
            {"name": name, "sap_id": code, "late_days": int(count)}
            for name, code, count in late_leaders
        ],
        "decisions": decisions,
        "work_start_time": rules.work_start_time.strftime("%H:%M") if rules else None,
    }
