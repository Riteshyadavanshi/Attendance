from datetime import date, datetime, timedelta, timezone
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest

from app.core.database import AsyncSessionLocal
from app.models import AttendanceRecord
from app.services import GeofenceService
from app.services.training import cycle_bounds, cycle_for, end_date_for


def today() -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


async def add_training(hr, title="Excel Basics", days=3, **extra) -> str:
    body = {
        "title": title,
        "category": "Technical/Functional",
        "description": "Learn it",
        "duration_days": days,
        "location": "Yashada, Pune",
        **extra,
    }
    response = await hr.post("/trainings", json=body)
    assert response.status_code == 200, response.text
    return response.json()["data"]["id"]


async def enroll(client, training_id) -> str:
    response = await client.post(f"/trainings/{training_id}/enroll")
    assert response.status_code == 200, response.text
    return response.json()["data"]["id"]


async def submit_default_feedback(client, enrollment: str, *, rating: int = 5, comments: str = "Very useful"):
    loaded = await client.get(f"/trainings/enrollments/{enrollment}/feedback-form")
    assert loaded.status_code == 200, loaded.text
    questions = loaded.json()["data"]["questions"]
    answers = {}
    for question in questions:
        if question["type"] == "rating":
            answers[question["id"]] = rating
        elif question["id"] == "q3":
            answers[question["id"]] = comments
        elif question["id"] == "signature":
            answers[question["id"]] = "Asha"
        else:
            answers[question["id"]] = comments
    saved = await client.post(
        f"/trainings/enrollments/{enrollment}/feedback-form", json={"answers": answers}
    )
    assert saved.status_code == 200, saved.text


def test_financial_year():
    assert cycle_for(date(2027, 3, 31)) == "2026-2027"
    assert cycle_for(date(2027, 4, 1)) == "2027-2028"
    assert cycle_bounds("2026-2027") == (date(2026, 4, 1), date(2027, 3, 31))


def test_end_date_skips_weekends():
    # Friday + 3 working days ends on Tuesday.
    assert end_date_for(date(2026, 12, 25), 3, [1, 2, 3, 4, 5]) == date(2026, 12, 29)


async def test_catalog_hides_duration_and_location(hr, asha):
    training_id = await add_training(hr)
    items = (await asha.get("/trainings/catalog")).json()["data"]
    assert set(items[0]) == {"id", "title", "category", "description", "my_status"}
    for path in ("/trainings", f"/trainings/{training_id}/sessions", "/trainings/enrollments"):
        assert (await asha.get(path)).status_code == 403

    response = await asha.post(f"/trainings/{training_id}/enroll")
    assert response.json()["data"]["location"] == "Yashada, Pune"
    assert "duration_days" not in response.text
    mine = (await asha.get("/trainings/my")).json()["data"]
    assert mine["items"][0]["location"] == "Yashada, Pune"
    assert "duration_days" not in str(mine)


async def test_selection_rules(hr, asha):
    ids = [await add_training(hr, title=f"Course {n}") for n in range(4)]
    await enroll(asha, ids[0])
    assert (await asha.post(f"/trainings/{ids[0]}/enroll")).status_code == 409
    await enroll(asha, ids[1])
    await enroll(asha, ids[2])
    assert (await asha.post(f"/trainings/{ids[3]}/enroll")).status_code == 409


async def test_archived_training_cannot_be_selected(hr, asha):
    training_id = await add_training(hr)
    await hr.patch(f"/trainings/{training_id}", json={"status": "Archived"})
    assert (await asha.get("/trainings/catalog")).json()["data"] == []
    assert (await asha.post(f"/trainings/{training_id}/enroll")).status_code == 404


async def test_complete_flow_to_compliant(hr, asha, outbox):
    long_course = await add_training(hr, title="Leadership", days=7, category="Behavioral")
    enrollment = await enroll(asha, long_course)

    feedback = {"rating": 5, "comments": "Very useful"}
    url = f"/trainings/enrollments/{enrollment}/feedback"
    assert (await asha.post(url, json=feedback)).status_code == 403

    response = await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    assert response.json()["data"]["updated"] == 1
    assert any("7 day(s)" in m.body for m in outbox)
    # Completing twice must not credit twice.
    again = await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    assert again.json()["data"] == {
        "updated": 0, "skipped": 1, "reasons": ["Already completed"],
    }  # fmt: skip

    progress = (await asha.get("/trainings/my")).json()["data"]["progress"]
    assert (progress["completed_days"], progress["compliant"]) == (7, True)

    assert (await asha.post(url, json={"rating": 6})).status_code == 422
    assert (await asha.post(url, json=feedback)).status_code == 403
    await submit_default_feedback(asha, enrollment, rating=5, comments="Very useful")
    again_form = await asha.post(
        f"/trainings/enrollments/{enrollment}/feedback-form",
        json={"answers": {"b_overall": 5, "q3": "Very useful"}},
    )
    assert again_form.status_code in {403, 409}

    data = (await hr.get("/training-analytics/summary")).json()["data"]
    assert data["total_employees"] == 3
    assert data["compliant_employees"] == 1
    assert data["average_rating"] == 5
    assert {g["name"]: g["compliant"] for g in data["by_zone"]} == {
        "Mumbai": 0, "Nagpur": 0, "Pune": 1,
    }  # fmt: skip
    listed = (await hr.get("/training-analytics/feedback?zone=Pune")).json()["data"]
    assert listed["items"][0]["feedback"]["comments"] == "Very useful"
    assert (await hr.get("/training-analytics/feedback?zone=Nagpur")).json()["data"]["total"] == 0


async def test_on_training_is_not_absent(hr, asha, world):
    enrollment = await enroll(asha, await add_training(hr, days=2))
    start = today() - timedelta(days=1)
    response = await hr.post(
        "/trainings/enrollments/schedule",
        json={"ids": [enrollment], "start_date": str(start)},
    )
    assert response.json()["data"]["updated"] == 1
    assert (await asha.get("/attendance/today")).json()["data"]["status"] == "on_training"
    board = (await hr.get("/attendance/dashboard")).json()["data"]
    assert (board["on_training"], board["present"], board["absent"]) == (1, 0, 2)

    await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    history = (await asha.get("/attendance/history")).json()["data"]
    assert [r["status"] for r in history] == ["on_training", "on_training"]

    # Undo: the credit and the attendance rows both go.
    await hr.post(
        "/trainings/enrollments/cancel", json={"ids": [enrollment], "reason": "Marked by mistake"}
    )
    assert (await asha.get("/attendance/history")).json()["data"] == []
    assert (await asha.get("/trainings/my")).json()["data"]["progress"]["completed_days"] == 0


async def test_half_day_counts_as_present(hr, world):
    async with AsyncSessionLocal() as db:
        me = (await hr.get("/employees/me")).json()["data"]["id"]
        response = await hr.get(f"/employees/{me}")
        assert response.status_code == 200
        from app.models import Employee

        employee = await db.get(Employee, UUID(world["ravi"]))
        db.add(
            AttendanceRecord(
                organization_id=employee.organization_id,
                employee_id=employee.id,
                date=today(),
                check_in_at=datetime.now(timezone.utc),
                status="half_day",
            )
        )
        await db.commit()
    board = (await hr.get("/attendance/dashboard")).json()["data"]
    assert (board["present"], board["absent"]) == (1, 2)


async def test_batch_completion_sheet(hr, asha, login):
    ravi = await login("EMP002")
    training_id = await add_training(hr)
    await enroll(asha, training_id)
    await enroll(ravi, training_id)
    csv = (
        "sap_id,training_title,completion_date\n"
        f"EMP001,excel basics,{today()}\n"
        f"EMP002,Excel Basics,{today() + timedelta(days=3)}\n"
        f"EMP999,Excel Basics,{today()}\n"
    )
    url = "/trainings/enrollments/complete-csv"
    files = {"file": ("done.csv", csv, "text/csv")}
    preview = (await hr.post(url + "?dry_run=true", files=files)).json()["data"]
    assert (preview["completed"], preview["error_count"]) == (1, 2)
    assert (await asha.get("/trainings/my")).json()["data"]["progress"]["completed_days"] == 0
    result = (await hr.post(url, files=files)).json()["data"]
    assert result["completed"] == 1
    assert (await asha.get("/trainings/my")).json()["data"]["progress"]["completed_days"] == 3


@pytest.mark.parametrize("report", ["compliance", "enrollments", "feedback"])
async def test_exports(hr, asha, report):
    enrollment = await enroll(asha, await add_training(hr, title="=cmd()"))
    await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    await submit_default_feedback(asha, enrollment, rating=4, comments="@SUM(A1)")
    response = await hr.get(f"/training-analytics/export/{report}")
    assert response.status_code == 200
    assert "EMP001" in response.text
    # Excel must not run text as a formula.
    assert ",=cmd" not in response.text and ",@SUM" not in response.text
    assert (await asha.get(f"/training-analytics/export/{report}")).status_code == 403


async def test_reminders_go_only_to_pending(hr, asha, outbox):
    enrollment = await enroll(asha, await add_training(hr, days=7))
    await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    outbox.clear()
    response = await hr.post("/training-analytics/reminders", json={})
    assert response.json()["data"]["queued"] == 2
    assert {m.to for m in outbox} == {"hr@example.com", "ravi@example.com"}


async def test_other_organization_is_isolated(hr, asha, login, world):
    training_id = await add_training(hr)
    enrollment = await enroll(asha, training_id)
    other = await login("hr2@example.com")
    assert (await other.get("/trainings")).json()["data"] == []
    assert (await other.patch(f"/trainings/{training_id}", json={"title": "Hack"})).status_code == 404
    response = await other.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    assert response.status_code == 404
    assert (await other.get(f"/employees/{world['asha']}")).status_code == 404


async def test_multiple_offices(hr, asha):
    pune = {"name": "Pune", "latitude": 18.52, "longitude": 73.85, "radius_meters": 200}
    assert (await hr.post("/office-locations", json=pune)).status_code == 200
    assert (await hr.post("/office-locations", json={**pune, "radius_meters": 500})).status_code == 200
    offices = (await hr.get("/office-locations")).json()["data"]
    assert [(o["name"], o["radius_meters"]) for o in offices] == [("Mumbai HQ", 300), ("Pune", 500)]
    near = await asha.get("/office-locations/current?latitude=18.52&longitude=73.85")
    assert near.json()["data"]["name"] == "Pune"

    async with AsyncSessionLocal() as db:
        org_id = UUID(offices[0]["organization_id"]) if "organization_id" in offices[0] else None
        if org_id is None:
            from sqlalchemy import select

            from app.models import OfficeLocation

            org_id = await db.scalar(select(OfficeLocation.organization_id).limit(1))
        assert (await GeofenceService().validate(db, org_id, 18.5201, 73.8501)).name == "Pune"


async def test_hr_can_assign_and_remove_training(hr, asha):
    training_id = await add_training(hr, title="Assign Me")
    employee_id = (await asha.get("/employees/me")).json()["data"]["id"]
    assigned = await hr.post(
        "/trainings/enrollments/assign",
        json={"employee_id": employee_id, "training_id": training_id},
    )
    assert assigned.status_code == 200, assigned.text
    enrollment_id = assigned.json()["data"]["id"]
    mine = (await asha.get("/trainings/my")).json()["data"]["items"]
    assert any(item["id"] == enrollment_id for item in mine)
    removed = await hr.post(
        "/trainings/enrollments/cancel",
        json={"ids": [enrollment_id], "reason": "Assigned the wrong course"},
    )
    assert removed.status_code == 200
    mine = (await asha.get("/trainings/my")).json()["data"]["items"]
    assert any(item["id"] == enrollment_id and item["status"] == "Cancelled" for item in mine)


async def test_training_feedback_uses_attached_form(hr, asha):
    form = await hr.post(
        "/feedback-forms",
        json={
            "title": "Course feedback",
            "questions": [
                {"id": "q1", "label": "How useful was this training?", "type": "rating", "required": True},
                {"id": "q2", "label": "Comments", "type": "text", "required": False},
            ],
        },
    )
    assert form.status_code == 200, form.text
    form_id = form.json()["data"]["id"]
    training_id = await add_training(hr, title="Form Course", days=2, feedback_form_id=form_id)
    enrollment = await enroll(asha, training_id)
    await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    blocked = await asha.post(
        f"/trainings/enrollments/{enrollment}/feedback",
        json={"rating": 5, "comments": "skip the form"},
    )
    assert blocked.status_code == 403
    loaded = await asha.get(f"/trainings/enrollments/{enrollment}/feedback-form")
    assert loaded.status_code == 200
    saved = await asha.post(
        f"/trainings/enrollments/{enrollment}/feedback-form",
        json={"answers": {"q1": 4, "q2": "Useful"}},
    )
    assert saved.status_code == 200, saved.text
    mine = (await asha.get("/trainings/my")).json()["data"]["items"]
    item = next(row for row in mine if row["id"] == enrollment)
    assert item["feedback"]["rating"] == 4
    assert item["feedback"]["comments"] == "Useful"


async def test_default_training_feedback_form_is_attached(hr, asha):
    forms = (await hr.get("/feedback-forms")).json()["data"]["items"]
    default = next(form for form in forms if form["is_default"])
    assert default["title"] == "Training Feedback Form"
    assert any(q["id"] == "b_overall" for q in default["questions"])
    training_id = await add_training(hr, title="Default Form Course")
    catalog = (await hr.get("/trainings")).json()["data"]
    attached = next(item for item in catalog if item["id"] == training_id)
    assert attached["feedback_form_id"] == default["id"]
    enrollment = await enroll(asha, training_id)
    await hr.post("/trainings/enrollments/complete", json={"ids": [enrollment]})
    packet = (await asha.get(f"/trainings/enrollments/{enrollment}/feedback-form")).json()["data"]
    assert packet["employee_code"] == "EMP001"
    assert packet["training_title"] == "Default Form Course"
    blocked = await hr.delete(f"/feedback-forms/{default['id']}")
    assert blocked.status_code == 403
