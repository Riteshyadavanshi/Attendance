async def test_hr_dashboard_requires_hr(asha):
    response = await asha.get("/hr/dashboard")
    assert response.status_code == 403


async def test_hr_dashboard_counts(hr, asha):
    data = (await hr.get("/hr/dashboard")).json()["data"]
    assert data["today"]["total_employees"] == 3
    assert data["today"]["absent"] == 3
    assert data["training"]["total_employees"] == 3
    assert data["days_distribution"][-1]["days"].endswith("+")
    assert any(item["href"] == "/hr/training/reports" for item in data["decisions"])
