from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.deps import CurrentUser, CurrentUserDep, DbSession, require_roles
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.core.roles import HR_ROLES
from app.models import Employee, LeaveRequest
from app.schemas import APIResponse, LeaveCreate

router = APIRouter()


@router.post("")
async def apply_leave(body: LeaveCreate, db: DbSession, user: CurrentUserDep):
    if not user.employee_id:
        raise ForbiddenError("Employee profile required")
    try:
        start, end = date.fromisoformat(body.start_date), date.fromisoformat(body.end_date)
    except ValueError:
        raise BadRequestError("Enter valid leave dates.") from None
    if end < start:
        raise BadRequestError("The end date is before the start date.")
    leave = LeaveRequest(
        organization_id=user.organization_id,
        employee_id=user.employee_id,
        leave_type=body.leave_type,
        start_date=start,
        end_date=end,
        reason=body.reason,
    )
    db.add(leave)
    await db.flush()
    return APIResponse(data={"id": str(leave.id), "status": leave.status})


@router.get("")
async def list_leave(db: DbSession, user: CurrentUserDep):
    query = (
        select(LeaveRequest, Employee.full_name, Employee.employee_code)
        .join(Employee, Employee.id == LeaveRequest.employee_id)
        .where(LeaveRequest.organization_id == user.organization_id)
    )
    if not user.has_role(*HR_ROLES):
        query = query.where(LeaveRequest.employee_id == user.employee_id)
    result = await db.execute(query.order_by(LeaveRequest.created_at.desc()))
    return APIResponse(
        data=[
            {
                "id": str(r.id),
                "employee_id": str(r.employee_id),
                "employee_name": name,
                "sap_id": code,
                "leave_type": r.leave_type,
                "start_date": str(r.start_date),
                "end_date": str(r.end_date),
                "status": r.status,
                "reason": r.reason,
            }
            for r, name, code in result.all()
        ]
    )


@router.patch("/{leave_id}")
async def update_leave(
    leave_id: UUID,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
    status: Literal["approved", "rejected"] = "approved",
):
    leave = await db.get(LeaveRequest, leave_id)
    if not leave or leave.organization_id != user.organization_id:
        raise NotFoundError("Leave request")
    leave.status = status
    leave.approved_by = user.id
    await db.flush()
    return APIResponse(data={"id": str(leave.id), "status": leave.status})
