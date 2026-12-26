"""Email a reminder to every employee below the required training days.

Run from a scheduler, for example at 10:00 on the 1st of each month:
    0 10 1 * * cd /path/to/Attendance && backend/.venv/bin/python scripts/send_training_reminders.py

Use --dry-run to only count the emails.
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from sqlalchemy import select

from app.core.database import AsyncSessionLocal, engine
from app.models import Organization
from app.services.mailer import send_mails
from app.services.reminders import pending_reminders


async def main(dry_run: bool) -> None:
    async with AsyncSessionLocal() as db:
        orgs = await db.execute(select(Organization).where(Organization.is_active.is_(True)))
        for org in orgs.scalars().all():
            mails = await pending_reminders(db, org.id)
            print(f"{org.name}: {len(mails)} reminder(s){' (dry run)' if dry_run else ''}")
            if not dry_run:
                await asyncio.to_thread(send_mails, mails)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main("--dry-run" in sys.argv))
