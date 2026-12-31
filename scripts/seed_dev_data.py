"""Initialize database tables and seed development data."""

import asyncio
import sys
from datetime import date, time, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import Base
from app.core.security import hash_password
from app.models import (
    AttendanceRule,
    Department,
    Employee,
    OfficeLocation,
    Organization,
    Role,
    Training,
    TrainingEnrollment,
    TrainingFeedback,
    User,
    UserRole,
)
from app.services.accounts import UNUSABLE_PASSWORD
from app.services.default_feedback_form import ensure_default_feedback_form
from app.services.training import cycle_for

settings = get_settings()
engine = create_async_engine(settings.database_url, echo=False)
Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

ROLES = ["employee", "hr"]

# email, role, SAP ID, name, cadre, zone. The last group is not activated yet.
USERS = [
    ("hr@demo.com", "hr", "HR001", "HR Admin", "HR", "Mumbai"),
    ("employee@demo.com", "employee", "EMP001", "Demo Employee", "IT", "Pune"),
    ("sneha@demo.com", "employee", "EMP002", "Sneha Kulkarni", "Civil", "Nagpur"),
    ("amit@demo.com", "employee", "EMP003", "Amit Deshmukh", "Electrical", "Nashik"),
    ("priya@demo.com", "employee", "EMP004", "Priya Shinde", "Finance", "Mumbai"),
]
NOT_ACTIVATED = [
    ("rahul@demo.com", "employee", "EMP005", "Rahul Pawar", "Civil", "Aurangabad"),
    ("meera@demo.com", "employee", "EMP006", "Meera Joshi", "Admin", "Amravati"),
]

# title, category, days, location, description
TRAININGS = [
    ("Advanced Excel for Office Work", "Technical/Functional", 2, "Computer Lab, Pune",
     "Formulas, pivot tables and clean reports for daily office work."),
    ("Public Procurement Rules", "Technical/Functional", 3, "Training Hall 2, Mumbai",
     "Tendering, evaluation and contract management under current rules."),
    ("Electrical Safety Practices", "Technical/Functional", 3, "Field Centre, Nashik",
     "Safe isolation, protective equipment and incident reporting."),
    ("Leadership and Team Building", "Behavioral", 5, "Yashada, Pune",
     "Lead teams, give feedback and handle conflict at work."),
    ("Citizen Communication", "Behavioral", 2, "Zonal Office, Nagpur",
     "Clear and respectful communication with the public."),
    ("Stress and Time Management", "Behavioral", 1, "Conference Room, Mumbai",
     "Simple methods to plan the day and manage pressure."),
]

# SAP ID, training number, days ago completed, rating
COMPLETED = [
    ("EMP002", 1, 60, 4), ("EMP002", 3, 30, 5),
    ("EMP003", 2, 45, 4), ("EMP004", 0, 20, 5), ("EMP004", 3, 10, None),
]  # fmt: skip


async def init_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print("Tables created.")


async def ensure_roles(db: AsyncSession) -> dict[str, Role]:
    roles_map: dict[str, Role] = {}
    for role_name in ROLES:
        result = await db.execute(select(Role).where(Role.name == role_name))
        role = result.scalar_one_or_none()
        if not role:
            role = Role(name=role_name, description=role_name.replace("_", " ").title())
            db.add(role)
            await db.flush()
        roles_map[role_name] = role
    return roles_map


async def seed():
    async with Session() as db:
        existing = await db.execute(select(Organization).where(Organization.slug == "demo-org"))
        org = existing.scalar_one_or_none()
        if org:
            await ensure_roles(db)
            await db.commit()
            print("Organization exists — ensured employee/hr roles.")
            print("Login HR: hr@demo.com / Demo@123")
            print("Login Employee: employee@demo.com / Demo@123")
            return

        org = Organization(name="Demo Organization", slug="demo-org", timezone="Asia/Kolkata")
        db.add(org)
        await db.flush()

        roles_map = await ensure_roles(db)

        dept = Department(organization_id=org.id, name="Engineering", code="ENG")
        db.add(dept)
        await db.flush()

        db.add(
            AttendanceRule(
                organization_id=org.id,
                work_start_time=time(9, 0),
                work_end_time=time(18, 0),
                late_threshold_minutes=15,
                half_day_threshold_hours=4.0,
                standard_hours=8.0,
                working_days=[1, 2, 3, 4, 5],
            )
        )

        db.add(
            OfficeLocation(
                organization_id=org.id,
                name="HQ Office",
                latitude=28.6139,
                longitude=77.2090,
                radius_meters=300,
            )
        )

        employees: dict[str, Employee] = {}
        for person in [*USERS, *NOT_ACTIVATED]:
            email, role_name, code, full_name, cadre, zone = person
            activated = person in USERS
            user = User(
                organization_id=org.id,
                email=email,
                password_hash=hash_password("Demo@123") if activated else UNUSABLE_PASSWORD,
                is_activated=activated,
            )
            db.add(user)
            await db.flush()

            db.add(
                UserRole(user_id=user.id, role_id=roles_map[role_name].id, organization_id=org.id)
            )

            emp = Employee(
                organization_id=org.id,
                user_id=user.id,
                department_id=dept.id,
                employee_code=code,
                full_name=full_name,
                cadre=cadre,
                zone=zone,
                workplace=f"{zone} Zonal Office",
                designation=role_name.replace("_", " ").title(),
            )
            db.add(emp)
            employees[code] = emp

        trainings = [
            Training(
                organization_id=org.id,
                title=title,
                category=category,
                duration_days=days,
                location=place,
                description=description,
            )
            for title, category, days, place, description in TRAININGS
        ]
        db.add_all(trainings)
        await db.flush()
        await ensure_default_feedback_form(db, org.id, attach_missing=True)
        for code, number, days_ago, rating in COMPLETED:
            day = date.today() - timedelta(days=days_ago)
            enrollment = TrainingEnrollment(
                organization_id=org.id,
                employee_id=employees[code].id,
                training_id=trainings[number].id,
                status="Completed",
                selected_date=day - timedelta(days=14),
                completion_date=day,
                days_credited=trainings[number].duration_days,
                cycle_year=cycle_for(day),
            )
            db.add(enrollment)
            await db.flush()
            if rating:
                db.add(
                    TrainingFeedback(
                        enrollment_id=enrollment.id,
                        rating=rating,
                        comments="Useful and practical sessions.",
                    )
                )

        await db.commit()
        print("Seed data created.")
        print("Login HR: hr@demo.com / Demo@123")
        print("Login Employee: employee@demo.com / Demo@123")


async def main():
    await init_db()
    await seed()
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
