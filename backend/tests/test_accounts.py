import re

HEADER = "sap_id,full_name,email,mobile_number,workplace,zone,cadre\n"


def _code(outbox) -> str:
    return re.search(r"\b\d{6}\b", outbox[-1].body).group()


async def test_login_by_sap_id_email_and_legacy_field(anon):
    for body in (
        {"identifier": "emp001", "password": "Demo@123"},
        {"identifier": "Asha@Example.com", "password": "Demo@123"},
        {"email": "asha@example.com", "password": "Demo@123"},
    ):
        response = await anon.post("/auth/login", json=body)
        assert response.status_code == 200, response.text
        assert response.json()["data"]["user"]["full_name"] == "Asha"


async def test_wrong_password_is_rejected_then_blocked(anon):
    body = {"identifier": "EMP001", "password": "nope"}
    codes = [(await anon.post("/auth/login", json=body)).status_code for _ in range(12)]
    assert codes[0] == 401
    assert codes[-1] == 429


async def test_import_then_activate_then_login(anon, hr, outbox):
    csv = HEADER + "EMP100,Neha Patil,neha@example.com,9876543210,Pune Office,pune,it\n"
    for dry_run in ("true", "false"):
        response = await hr.post(
            f"/employees/import?dry_run={dry_run}", files={"file": ("m.csv", csv, "text/csv")}
        )
        assert response.json()["data"]["created"] == 1, response.text

    # Not activated yet: no password works, including the stored marker.
    for password in ("!", "Demo@123"):
        response = await anon.post(
            "/auth/login", json={"identifier": "EMP100", "password": password}
        )
        assert response.status_code == 401

    assert (await anon.post("/auth/otp/request", json={"identifier": "EMP100"})).status_code == 200
    assert outbox[-1].to == "neha@example.com"
    body = {"identifier": "EMP100", "code": _code(outbox), "password": "Strong@123"}
    assert (await anon.post("/auth/otp/confirm", json=body)).status_code == 200
    # A code works once.
    assert (await anon.post("/auth/otp/confirm", json=body)).status_code == 400
    response = await anon.post(
        "/auth/login", json={"identifier": "EMP100", "password": "Strong@123"}
    )
    assert response.status_code == 200

    people = (await hr.get("/employees?zone=Pune&cadre=IT")).json()["data"]["items"]
    assert {p["employee_code"] for p in people} == {"EMP001", "EMP100"}


async def test_otp_does_not_reveal_unknown_accounts(anon, outbox):
    known = await anon.post("/auth/otp/request", json={"identifier": "EMP001"})
    unknown = await anon.post("/auth/otp/request", json={"identifier": "NOBODY"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert len(outbox) == 1


async def test_otp_locks_after_wrong_attempts(anon, outbox):
    await anon.post("/auth/otp/request", json={"identifier": "EMP001"})
    code = _code(outbox)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        response = await anon.post(
            "/auth/otp/confirm",
            json={"identifier": "EMP001", "code": wrong, "password": "Strong@123"},
        )
        assert response.status_code in (400, 429)
    response = await anon.post(
        "/auth/otp/confirm",
        json={"identifier": "EMP001", "code": code, "password": "Strong@123"},
    )
    assert response.status_code in (400, 429)


async def test_refresh_stops_after_password_change(anon, outbox):
    login = await anon.post(
        "/auth/login", json={"identifier": "EMP001", "password": "Demo@123"}
    )
    token = login.json()["data"]["refresh_token"]
    response = await anon.post("/auth/refresh", json={"refresh_token": token})
    assert response.status_code == 200
    assert response.json()["data"]["access_token"]

    await anon.post("/auth/otp/request", json={"identifier": "EMP001"})
    body = {"identifier": "EMP001", "code": _code(outbox), "password": "Strong@123"}
    assert (await anon.post("/auth/otp/confirm", json=body)).status_code == 200
    response = await anon.post("/auth/refresh", json={"refresh_token": token})
    assert response.status_code == 401


async def test_import_reports_bad_rows_and_protects_hr_email(hr):
    csv = (
        HEADER
        + "EMP001,Asha Rao,asha@example.com,9876543210,Pune,Pune,IT\n"
        + "EMP201,Bad Mobile,bad@example.com,123,Pune,Pune,IT\n"
        + "EMP202,Taken Mail,ravi@example.com,9876543211,Pune,Pune,IT\n"
        + "HR001,Hr,evil@example.com,9876543212,Mumbai,Mumbai,HR\n"
    )
    response = await hr.post("/employees/import", files={"file": ("m.csv", csv, "text/csv")})
    data = response.json()["data"]
    assert (data["created"], data["updated"], data["error_count"]) == (0, 1, 3), data
    assert [e["row"] for e in data["errors"]] == [3, 4, 5]


async def test_hr_cannot_grant_admin_or_switch_organization(hr, world):
    body = {"email": "x@example.com", "employee_code": "X1", "full_name": "X"}
    response = await hr.post("/employees", json={**body, "roles": ["super_admin"]})
    assert response.status_code == 403
    response = await hr.get("/employees", headers={"X-Org-Id": world["org_two"]})
    assert "HR900" not in {e["employee_code"] for e in response.json()["data"]["items"]}
    assert (await hr.post("/employees", json=body)).status_code == 200
    assert (await hr.post("/employees", json=body)).status_code == 409


async def test_deactivated_employee_loses_access(hr, asha, world):
    response = await hr.patch(f"/employees/{world['asha']}", json={"is_active": False})
    assert response.status_code == 200
    assert (await asha.get("/employees/me")).status_code == 401
    inactive = (await hr.get("/employees?active=false")).json()["data"]["items"]
    assert [e["employee_code"] for e in inactive] == ["EMP001"]
