"""API tests run against a temporary SQLite database, never the configured one."""

import os
import tempfile
from datetime import time
from pathlib import Path

_TMP = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{Path(_TMP.name) / 'test.db'}"
os.environ["APP_ENV"] = "test"
os.environ["REDIS_URL"] = "redis://127.0.0.1:1/0"
os.environ["SMTP_HOST"] = "smtp.invalid"

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.core.database import AsyncSessionLocal, Base, engine  # noqa: E402
from app.core.rate_limit import rate_limiter  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    AttendanceRule,
    Employee,
    OfficeLocation,
    Organization,
    Role,
    User,
    UserRole,
)

PASSWORD = "Demo@123"
PASSWORD_HASH = hash_password(PASSWORD)


@pytest.fixture
async def outbox(monkeypatch):
    """Capture emails instead of sending them."""
    sent = []
    for module in ("auth", "training", "training_analytics"):
        monkeypatch.setattr(f"app.api.v1.{module}.send_mails", sent.extend)
    return sent


@pytest.fixture
async def world(outbox):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    rate_limiter._memory.clear()

    ids = {}
    async with AsyncSessionLocal() as db:
        roles = {n: Role(name=n) for n in ("employee", "hr", "super_admin")}
        orgs = {n: Organization(name=n, slug=n, timezone="Asia/Kolkata") for n in ("one", "two")}
        db.add_all([*roles.values(), *orgs.values()])
        await db.flush()
        for org in orgs.values():
            db.add(
                AttendanceRule(
                    organization_id=org.id,
                    work_start_time=time(9, 0),
                    work_end_time=time(18, 0),
                    working_days=[1, 2, 3, 4, 5, 6, 7],
                )
            )
        db.add(
            OfficeLocation(
                organization_id=orgs["one"].id,
                name="Mumbai HQ",
                latitude=19.0,
                longitude=72.8,
                radius_meters=300,
            )
        )
        for key, org, role, code, cadre, zone in (
            ("hr", "one", "hr", "HR001", "HR", "Mumbai"),
            ("asha", "one", "employee", "EMP001", "IT", "Pune"),
            ("ravi", "one", "employee", "EMP002", "Civil", "Nagpur"),
            ("hr2", "two", "hr", "HR900", "HR", "Mumbai"),
        ):
            user = User(
                organization_id=orgs[org].id,
                email=f"{key}@example.com",
                password_hash=PASSWORD_HASH,
            )
            db.add(user)
            await db.flush()
            db.add(UserRole(user_id=user.id, role_id=roles[role].id, organization_id=orgs[org].id))
            employee = Employee(
                organization_id=orgs[org].id,
                user_id=user.id,
                employee_code=code,
                full_name=key.title(),
                cadre=cadre,
                zone=zone,
            )
            db.add(employee)
            await db.flush()
            ids[key] = str(employee.id)
        ids["org_two"] = str(orgs["two"].id)
        await db.commit()
    yield ids
    await engine.dispose()


@pytest.fixture
async def anon(world):
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test/api/v1"
    ) as client:
        yield client


@pytest.fixture
async def login(anon):
    clients = []

    async def _login(identifier: str, password: str = PASSWORD) -> AsyncClient:
        response = await anon.post(
            "/auth/login", json={"identifier": identifier, "password": password}
        )
        assert response.status_code == 200, response.text
        token = response.json()["data"]["access_token"]
        client = AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test/api/v1",
            headers={"Authorization": f"Bearer {token}"},
        )
        clients.append(client)
        return client

    yield _login
    for client in clients:
        await client.aclose()


@pytest.fixture
async def hr(login):
    return await login("hr@example.com")


@pytest.fixture
async def asha(login):
    return await login("EMP001")
