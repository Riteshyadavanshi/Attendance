from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.v1.training import enrollment_out
from app.core.deps import CurrentUser, CurrentUserDep, DbSession, require_roles
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.core.roles import HR_ROLES
from app.models import Employee, TrainingEnrollment, User
from app.schemas import (
    APIResponse,
    EmployeeCreate,
    EmployeeOut,
    EmployeeProfileOut,
    EmployeeProfileUpdate,
    EmployeeUpdate,
)
from app.services import OrganizationService
from app.services.csv_utils import read_csv
from app.services.employee_import import (
    ALIASES,
    REQUIRED_COLUMNS,
    import_employees,
    normalize_mobile,
)
from app.services.training import audit, enrollment_query, training_service

router = APIRouter()
org_service = OrganizationService()


def _employee_out(employee: Employee) -> dict:
    out = EmployeeOut.model_validate(employee).model_dump()
    out["email"] = employee.user.email if employee.user else None
    out["is_activated"] = employee.user.is_activated if employee.user else False
    return out


def _compute_age(dob: date | None) -> int | None:
    if not dob:
        return None
    today = date.today()
    years = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    return years if years >= 0 else None


def _profile_out(employee: Employee) -> dict:
    out = EmployeeProfileOut(
        id=employee.id,
        employee_code=employee.employee_code,
        full_name=employee.full_name,
        cadre=employee.cadre,
        zone=employee.zone,
        workplace=employee.workplace,
        mobile=employee.mobile,
        designation=employee.designation,
        department_id=employee.department_id,
        department_name=employee.department.name if employee.department else None,
        gender=employee.gender,
        date_of_birth=employee.date_of_birth,
        age=_compute_age(employee.date_of_birth),
        location=employee.location,
        email=employee.user.email if employee.user else None,
        face_enrolled=employee.face_enrolled,
    )
    return out.model_dump(mode="json")


async def _current_employee(db: DbSession, user: CurrentUser) -> Employee:
    if not user.employee_id:
        raise ForbiddenError("Employee profile required")
    result = await db.execute(
        select(Employee)
        .options(selectinload(Employee.user), selectinload(Employee.department))
        .where(Employee.id == user.employee_id)
    )
    employee = result.scalar_one_or_none()
    if not employee:
        raise NotFoundError("Employee")
    return employee


@router.get("/me")
async def get_my_profile(db: DbSession, user: CurrentUserDep):
    employee = await _current_employee(db, user)
    return APIResponse(data=_profile_out(employee))


@router.patch("/me")
async def update_my_profile(body: EmployeeProfileUpdate, db: DbSession, user: CurrentUserDep):
    employee = await _current_employee(db, user)
    if body.gender is not None:
        employee.gender = body.gender.strip() or None
    if body.date_of_birth is not None:
        employee.date_of_birth = body.date_of_birth
    if body.location is not None:
        employee.location = body.location.strip() or None
    await db.flush()
    return APIResponse(data=_profile_out(employee), message="Profile updated")


@router.get("")
async def list_employees(
    db: DbSession,
    user: CurrentUserDep,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str | None = Query(None, max_length=120),
    cadre: str | None = None,
    zone: str | None = None,
    active: bool = True,
):
    user.require_role(*HR_ROLES)
    offset = (page - 1) * limit
    base = select(Employee).where(
        Employee.organization_id == user.organization_id,
        Employee.is_active.is_(active),
    )

    if cadre:
        base = base.where(Employee.cadre == cadre)
    if zone:
        base = base.where(Employee.zone == zone)

    term = (search or "").strip()
    if term:
        base = base.outerjoin(User, Employee.user).where(
            or_(
                Employee.full_name.icontains(term, autoescape=True),
                Employee.employee_code.icontains(term, autoescape=True),
                Employee.designation.icontains(term, autoescape=True),
                User.email.icontains(term, autoescape=True),
            )
        )

    total_result = await db.execute(select(func.count()).select_from(base.subquery()))
    total = total_result.scalar_one()

    result = await db.execute(
        base.options(selectinload(Employee.user))
        .order_by(Employee.full_name, Employee.id)
        .offset(offset)
        .limit(limit)
    )
    employees = result.scalars().all()
    items = [_employee_out(e) for e in employees]

    return APIResponse(
        data={
            "items": items,
            "page": page,
            "limit": limit,
            "total": total,
            "has_more": offset + len(items) < total,
        }
    )


@router.post("")
async def create_employee(
    body: EmployeeCreate,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    data = body.model_dump()
    data["mobile"] = await _clean_mobile(db, user, data["mobile"])
    if not set(data["roles"]) <= {"employee", "hr"} and not user.has_role("super_admin"):
        raise ForbiddenError("You can only assign the Employee or HR role.")

    employee = await org_service.create_employee(
        db,
        user.organization_id,
        data,
    )
    result = await db.execute(
        select(Employee)
        .options(selectinload(Employee.user))
        .where(Employee.id == employee.id)
    )
    emp = result.scalar_one()
    return APIResponse(data=_employee_out(emp))


@router.post("/import")
async def import_master_csv(
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
    file: Annotated[UploadFile, File()],
    dry_run: bool = False,
):
    """Create or update employees by SAP ID. Rows with problems are reported and skipped."""
    rows = await read_csv(file, REQUIRED_COLUMNS, ALIASES)
    data = await import_employees(db, user.organization_id, rows, dry_run)
    if not dry_run:
        audit(
            db, user.organization_id, user.id, "employees.import", "employees",
            created=data["created"], updated=data["updated"], errors=data["error_count"],
        )  # fmt: skip
    return APIResponse(data=data)


async def _clean_mobile(
    db: DbSession, user: CurrentUser, value: str | None, employee_id: UUID | None = None
) -> str | None:
    if not (value or "").strip():
        return None
    mobile = normalize_mobile(value)
    if not mobile:
        raise BadRequestError("Enter a 10-digit Indian mobile number.")
    query = select(Employee.id).where(
        Employee.organization_id == user.organization_id, Employee.mobile == mobile
    )
    if employee_id:
        query = query.where(Employee.id != employee_id)
    if await db.scalar(query.limit(1)):
        raise ConflictError("This mobile number belongs to another employee.")
    return mobile


async def _org_employee(db: DbSession, user: CurrentUser, employee_id: UUID) -> Employee:
    result = await db.execute(
        select(Employee)
        .options(selectinload(Employee.user).selectinload(User.roles))
        .where(Employee.id == employee_id, Employee.organization_id == user.organization_id)
    )
    employee = result.scalar_one_or_none()
    if not employee:
        raise NotFoundError("Employee")
    return employee


@router.get("/{employee_id}")
async def get_employee(
    employee_id: UUID,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    """Employee with training progress, history and feedback."""
    employee = await _org_employee(db, user, employee_id)
    records = await db.execute(
        enrollment_query(user.organization_id, employee_id=employee_id).order_by(
            TrainingEnrollment.created_at.desc()
        )
    )
    return APIResponse(
        data={
            "employee": _employee_out(employee),
            "progress": await training_service.progress(db, user.organization_id, employee_id),
            "trainings": [enrollment_out(r) for r in records.scalars()],
        }
    )


@router.patch("/{employee_id}")
async def update_employee(
    employee_id: UUID,
    body: EmployeeUpdate,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    employee = await _org_employee(db, user, employee_id)
    changes = body.model_dump(exclude_unset=True)
    active = changes.pop("is_active", None)
    if active is False and employee.user_id == user.id:
        raise BadRequestError("You cannot deactivate your own account.")
    roles = {r.name for r in employee.user.roles}
    if active is not None and roles - {"employee", "hr"} and not user.has_role("super_admin"):
        raise ForbiddenError("Only a super admin can change this account.")
    if "mobile" in changes:
        changes["mobile"] = await _clean_mobile(db, user, changes["mobile"], employee_id)
    if changes.get("full_name", "") is None:
        changes.pop("full_name")
    for name, value in changes.items():
        setattr(employee, name, (value or "").strip() or None)
    if active is not None:
        employee.is_active = active
        employee.user.is_active = active
    audit(
        db, user.organization_id, user.id, "employees.update", "employees",
        id=str(employee_id), changes=body.model_dump(exclude_unset=True),
    )  # fmt: skip
    await db.flush()
    return APIResponse(data=_employee_out(employee), message="Employee updated")
