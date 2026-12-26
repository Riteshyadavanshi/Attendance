from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.deps import CurrentUser, DbSession, require_roles
from app.core.roles import HR_ROLES
from app.schemas import APIResponse
from app.services.hr_dashboard import hr_dashboard

router = APIRouter()


@router.get("")
async def dashboard(
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    """Attendance, training, leave and the follow-ups HR should act on."""
    return APIResponse(data=await hr_dashboard(db, user.organization_id))
