from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.services.mailer import Mail
from app.services.training import compliance_rows, cycle_bounds, cycle_for, today_for


async def pending_reminders(
    db: AsyncSession, org_id: UUID, cadre: str | None = None, zone: str | None = None
) -> list[Mail]:
    settings = get_settings()
    required = settings.training_required_days
    cycle = cycle_for(await today_for(db, org_id))
    _, deadline = cycle_bounds(cycle)
    return [
        Mail(
            to=email,
            subject=f"Training reminder: {required - days} day(s) pending for {cycle}",
            body=(
                f"Dear {employee.full_name},\n\n"
                f"You have completed {days} of {required} mandatory training days "
                f"for {cycle}. Please complete the remaining {required - days} day(s) "
                f"by {deadline:%d %b %Y}.\n\n"
                f"Select a training: {settings.portal_url}/trainings\n"
            ),
        )
        for employee, email, days in await compliance_rows(db, org_id, cycle, cadre, zone)
        if days < required
    ]
