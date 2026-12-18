from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import insert
from test_meals import MOBILE, prepare_health, sign_in

from app.application.nutrition import meals
from app.application.tracking import logs as tracking
from app.application.training import training_plan
from app.config import get_settings
from app.domain.training.workout import Workout, WorkoutExercise
from app.infrastructure.adapters.health.models import plan_sessions, plans, screenings, workout_logs
from app.infrastructure.adapters.health.store import workout_schema
from app.infrastructure.adapters.meals.models import meal_logs
from app.infrastructure.adapters.tracking.models import habit_waterings

NOW = datetime(2026, 3, 1, 17, 30, tzinfo=UTC)
TODAY = date(2026, 3, 2)


# nnkienn: cố định giờ UTC qua nửa đêm địa phương để kiểm ngày của hồ sơ
@pytest.fixture(autouse=True)
def local_midnight(monkeypatch):
    # nnkienn: cung cấp giờ cố định riêng cho luồng theo dõi
    class FrozenDatetime(datetime):
        # nnkienn: luôn trả mốc kiểm thử đúng múi giờ được hỏi
        @classmethod
        def now(cls, tz=None):
            return NOW.astimezone(tz)

    monkeypatch.setattr(tracking, "datetime", FrozenDatetime)
    monkeypatch.setattr(meals, "datetime", FrozenDatetime)
    return FrozenDatetime


# nnkienn: kiểm ghi, sửa, gửi lại, xem theo ngày, xóa và tách riêng từng hồ sơ
@pytest.mark.anyio
async def test_water_log_crud_and_local_day(auth_case):
    client, mail, _ = auth_case
    profile_id, headers = await sign_in(client, mail)
    _, unverified = await sign_in(client, mail, verify=False)
    other_id, other = await sign_in(client, mail)
    endpoint = f"/water-logs/{uuid4()}"
    entry = {"day": str(TODAY), "amount_ml": 250}
    assert (await client.put(endpoint, headers=unverified, json=entry)).status_code == 403
    assert (await client.put(endpoint, headers=headers, json=entry)).status_code == 409
    await prepare_health(client, profile_id, headers)
    await prepare_health(client, other_id, other)

    created = await client.put(endpoint, headers=headers, json=entry)
    assert created.status_code == 201, created.text
    created_body = created.json()
    retry = await client.put(endpoint, headers=headers, json=entry)
    assert retry.status_code == 200 and retry.json() == created_body
    # nnkienn: PUT trả kèm day_summary/habit_tree, GET trả riêng bản ghi WaterEntry
    entry_keys = ("id", "day", "amount_ml", "created_at")
    assert (await client.get(endpoint, headers=headers)).json() == {
        k: created_body[k] for k in entry_keys
    }
    assert created_body["day_summary"]["total_ml"] == 250
    assert (await client.get(endpoint, headers=other)).status_code == 404
    assert (await client.delete(endpoint, headers=other)).status_code == 204
    invalid = await client.put(endpoint, headers=headers, json={**entry, "amount_ml": 0})
    assert invalid.status_code == 422
    future = await client.put(endpoint, headers=headers, json={**entry, "day": "2026-03-03"})
    assert future.status_code == 422

    updated = await client.put(endpoint, headers=headers, json={**entry, "amount_ml": 400})
    updated_body = updated.json()
    assert {k: updated_body[k] for k in entry_keys} == {
        **{k: created_body[k] for k in entry_keys}, "amount_ml": 400,
    }
    assert updated_body["day_summary"]["total_ml"] == 400
    page = await client.get("/water-logs?offset=1", headers=headers)
    assert page.headers["cache-control"] == "no-store"
    page_body = page.json()
    for key, expected in {
        "day": str(TODAY), "total_ml": 400, "total": 1, "entries": [],
        "goal_ml": 2000, "glass_ml": 250, "remaining_ml": 1600,
        "glasses_ml": [250, 150, 0, 0, 0, 0, 0, 0], "goal_reached": False,
    }.items():
        assert page_body[key] == expected
    assert page_body["presets_ml"] == [125, 250, 500]
    assert len(page_body["glasses"]) == 8
    response = await client.put(endpoint, headers=headers, json={**entry, "amount_ml": 2100})
    assert response.status_code == 200
    reached = (await client.get("/water-logs", headers=headers)).json()
    assert reached["remaining_ml"] == 0
    assert reached["glasses_ml"] == [250] * 8
    yesterday = await client.put(endpoint, headers=headers, json={**entry, "day": "2026-03-01"})
    assert yesterday.status_code == 200
    assert (await client.get("/water-logs", headers=headers)).json()["total_ml"] == 0
    previous_day = "/water-logs?day=2026-03-01"
    assert (await client.get(previous_day, headers=headers)).json()["total_ml"] == 250
    assert (await client.delete(endpoint, headers=headers)).status_code == 204
    assert (await client.get(previous_day, headers=headers)).json()["total_ml"] == 0


# nnkienn: tổng hợp bữa đã xác nhận, nước, buổi tập, đau và số cân đúng kỳ
@pytest.mark.anyio
async def test_report_periods_and_totals(auth_case):
    client, mail, db = auth_case
    profile_id, headers = await sign_in(client, mail)
    await prepare_health(client, profile_id, headers)
    profile_uuid, screening_id, plan_id = UUID(profile_id), uuid4(), uuid4()
    yesterday = TODAY - timedelta(days=1)
    await db.execute(insert(screenings).values(
        id=screening_id, profile_id=profile_uuid, answers={},
        result="ok", advice="", created_at=NOW,
    ))
    await db.execute(insert(plans).values(
        id=plan_id, profile_id=profile_uuid, profile_revision=uuid4(), screening_id=screening_id,
        week_start=yesterday - timedelta(days=6),
    ))
    await db.execute(insert(plan_sessions), [
        {"id": uuid4(), "plan_id": plan_id, "day": day} for day in (TODAY, yesterday)
    ])
    exercise = WorkoutExercise("push", "wall-push-up", "Bài mẫu", "", sets_completed=2)
    measured = WorkoutExercise("push", "wall-push-up", "Bài mẫu", "",
                               sets_completed=2, elapsed_seconds=600)
    workouts = (
        (TODAY, Workout((measured,), started_at=NOW - timedelta(minutes=10),
                         finished_at=NOW, pain_reports=2,
                         pain_exercise_ids=frozenset({"demo"}))),
        (yesterday, Workout((exercise,), finished_at=NOW, stopped="pain")),
    )
    await db.execute(insert(workout_logs), [
        {"plan_id": plan_id, "day": day, "updated_at": NOW,
         "details": workout_schema.dump_python(workout, mode="json")}
        for day, workout in workouts
    ])
    today_macros = {"protein_g": 10.12, "fat_g": 2.75, "carb_g": 22.5}
    yesterday_macros = {"protein_g": 21.65, "fat_g": 8, "carb_g": 7.05}
    partial_macros = {"protein_g": None, "fat_g": 1.5, "carb_g": 4}
    no_macros = {"protein_g": 0, "fat_g": 0, "carb_g": 0}
    unknown_macros = {"protein_g": None, "fat_g": None, "carb_g": None}
    await db.execute(insert(meal_logs), [
        {"profile_id": profile_uuid, "id": uuid4(), "day": day, "created_at": NOW,
         "confirmed_at": confirmed_at, "items": [], "calories": calories, "macros": macros}
        for day, confirmed_at, calories, macros in (
            (TODAY, NOW, 320, today_macros),
            (yesterday, NOW, 180, yesterday_macros),
            (TODAY, None, 500, {}),
            (date(2026, 2, 1), NOW, 70, partial_macros),
            (date(2026, 2, 1), NOW, 55, {"protein_g": 3, "fat_g": 0.5, "carb_g": 3}),
            (date(2026, 2, 2), NOW, 61, {"protein_g": 1, "fat_g": 0.35, "carb_g": 5.1}),
            (date(2026, 2, 28), NOW, 90, {}),
        )
    ])
    for day, ml in (("2026-02-01", 100), ("2026-02-28", 999), ("2026-03-02", 700)):
        created = await client.put(
            f"/water-logs/{uuid4()}", headers=headers, json={"day": day, "amount_ml": ml},
        )
        assert created.status_code == 201
    for day, kg in (("2026-03-01", 80.15), ("2026-03-02", 79.95)):
        created = await client.put(f"/weight-logs/{day}", headers=headers, json={"weight_kg": kg})
        assert created.status_code == 201

    url = f"/profiles/{profile_id}/reports"
    res = await client.get(url, headers=headers, params={"period": "month"})
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"
    report = res.json()
    assert report["timezone"] == "Asia/Ho_Chi_Minh"
    current, previous = report["current"], report["previous"]
    assert (current["start_day"], current["end_day"], current["through_day"]) == (
        "2026-03-01", "2026-03-31", "2026-03-02",
    )
    assert previous["through_day"] == "2026-02-02"
    assert previous["totals"]["nutrition"]["water_ml"] == 100
    assert previous["totals"]["nutrition"]["consumed_macros"] == {
        "protein_g": None, "fat_g": 2.35, "carb_g": 12.1,
    }
    assert current["totals"]["nutrition"] == {
        "water_ml": 700, "water_entries": 1, "consumed_calories": 500, "confirmed_meals": 2,
        "consumed_macros": {"protein_g": 31.77, "fat_g": 10.75, "carb_g": 29.55},
    }
    assert [point["nutrition"]["consumed_macros"] for point in report["days"]] == [
        yesterday_macros, today_macros,
    ]
    assert current["totals"]["days_with_pain"] == 2
    assert current["totals"]["pain_reports"] is None
    assert [point["pain_reports"] for point in report["days"]] == [None, 2]
    assert current["totals"]["active_days"] == 1
    assert current["totals"]["completed_workouts"] == 1
    assert current["totals"]["completed_sets"] == 4
    assert current["totals"]["weight_change_kg"] == -0.20
    assert [point["day"] for point in report["days"]] == ["2026-03-01", "2026-03-02"]

    assert (await client.delete("/weight-logs/2026-03-02", headers=headers)).status_code == 204
    daily = (await client.get(url, headers=headers, params={"period": "day"})).json()
    assert daily["days"][0]["weight_kg"] is None
    assert daily["current"]["totals"]["nutrition"]["consumed_macros"] == today_macros
    legacy = await client.get(url, headers=headers, params={"period": "day", "day": "2026-02-28"})
    assert legacy.json()["today"] == str(TODAY)
    assert legacy.json()["current"]["totals"]["nutrition"]["consumed_macros"] == unknown_macros
    logged = await client.post(
        "/activity-logs", headers=headers, json={"kind": "pickleball", "minutes": 10},
    )
    assert logged.status_code == 201
    weekly = (await client.get(url, headers=headers)).json()
    assert report["weekly_recap_day"] is None
    assert weekly["weekly_recap_day"] == "2026-03-01"
    assert weekly["goal_minutes"] == 10
    assert weekly["current"]["totals"]["average_calories"] == 320
    assert weekly["current"]["totals"]["active_days"] == 1
    assert weekly["current"]["start_day"] == "2026-03-02"
    assert weekly["current"]["end_day"] == "2026-03-08"
    assert weekly["current"]["totals"]["nutrition"]["consumed_macros"] == today_macros
    assert weekly["previous"]["totals"]["nutrition"]["consumed_macros"] == no_macros
    summary = await client.get(f"/profiles/{profile_id}/weekly-summary", headers=headers)
    assert summary.status_code == 200 and summary.json()["report"] == weekly
    nutrition = summary.json()["nutrition"]
    assert nutrition["days_logged"] == 1 and nutrition["days_in_target"] == 0
    assert nutrition["days"][0]["status"] == "outside_target"
    assert all(point["status"] == "unlogged" for point in nutrition["days"][1:])
    # Nền 2075 kcal + 10 phút × (3 − 1) × 3,5 × 80,15 / 200 = 2103 kcal.
    assert nutrition["days"][0]["expended_calories"] == 2103
    assert nutrition["net_calories"] == 320 - 2103
    daily_meals = (await client.get("/meals/today", headers=headers)).json()
    assert daily_meals["expended_calories"] == 2103 and daily_meals["has_workout"]
    assert daily_meals["protein_shortfall_g"] == daily_meals["macro_targets"]["protein_g"] - 10.12
    assert daily_meals["remaining_calories"] == daily_meals["calorie_target"] - 320
    assert summary.json()["trend_kg"] is None
    await db.execute(insert(habit_waterings), [
        {"profile_id": profile_uuid, "day": TODAY - timedelta(days=i), "created_at": NOW}
        for i in range(21)
    ])
    recap_url = f"/profiles/{profile_id}/weekly-summary"
    recap = (await client.get(recap_url, headers=headers)).json()
    assert recap["watered_days"] == 1 and recap["garden"]["story_key"] == "first_harvest"
    past_week = (await client.get(
        recap_url, headers=headers, params={"day": str(yesterday)},
    )).json()
    assert past_week["watered_days"] == 7 and past_week["garden"]["story_key"] == "green_apple"
    card_url = "/profiles/me/weekly-card"
    past = (await client.get(card_url, headers=headers, params={"day": str(yesterday)})).json()
    assert (past["tree_stage_index"], past["mature_tree_count"], past["story_key"]) == (
        5, 0, "green_apple",
    )
    card = await client.get(card_url, headers=headers, params={"day": str(TODAY)})
    assert card.status_code == 200 and card.headers["cache-control"] == "no-store"
    card_body = card.json()
    for key, expected in {
        "start_day": weekly["current"]["start_day"], "end_day": weekly["current"]["end_day"],
        "completed_workouts": weekly["current"]["totals"]["completed_workouts"],
        "workout_streak_weeks": summary.json()["workout_streak_weeks"],
        "days_in_target": nutrition["days_in_target"],
        "tree_stage_index": 0, "mature_tree_count": 1, "story_key": "first_harvest",
        "homepage_url": str(get_settings().auth_public_web_url),
    }.items():
        assert card_body[key] == expected
    assert isinstance(card_body["scene"], str) and isinstance(card_body["props"], dict)
    leap = (await client.get(url, headers=headers, params={"period": "month", "day": "2024-02-20"}))
    assert leap.json()["current"]["end_day"] == "2024-02-29" and len(leap.json()["days"]) == 29
    assert (await client.get(url, headers=headers, params={"day": "2026-03-03"})).status_code == 422


# nnkienn: người quản lý đã xác minh chỉ nhận số liệu được chia sẻ, người lạ nhận 404
@pytest.mark.anyio
async def test_managed_report_hides_private_nutrition(auth_case):
    client, mail, db = auth_case
    manager_id, manager = await sign_in(client, mail)
    await prepare_health(client, manager_id, manager)
    _, stranger = await sign_in(client, mail)
    root = "/auth/managed-profiles"
    created = await client.post(root, headers=manager, json={"display_name": "Bác Hoa"})
    assert created.status_code == 201
    profile_id = created.json()["id"]
    invite = await client.post(f"{root}/{profile_id}/invite", headers=manager)
    session = await client.post(
        "/auth/managed-login", headers=MOBILE, json={"code": invite.json()["qr_token"]},
    )
    owner = {"Authorization": f"Bearer {session.json()['access_token']}"}
    await prepare_health(client, profile_id, owner)
    data = f"/profiles/{profile_id}/data"
    for denied in (manager, stranger):
        assert (await client.get(data, headers=denied)).status_code == 404
        assert (await client.post(
            f"/profiles/{profile_id}/withdraw-consent", headers=denied, json={"password": "x"},
        )).status_code == 404
    activity = await client.post("/activity-logs", headers=owner, json={
        "kind": "pickleball", "minutes": 15,
    })
    assert activity.status_code == 201 and activity.json()["intensity"] is None
    path = "/activity-logs/" + activity.json()["id"]
    assert (await client.delete(path, headers=manager)).status_code == 404
    saved = await client.put(f"/water-logs/{uuid4()}", headers=owner, json={
        "day": str(TODAY), "amount_ml": 250,
    })
    assert saved.status_code == 201
    weighed = await client.put("/weight-logs/2026-03-02", headers=owner, json={"weight_kg": 71})
    assert weighed.status_code == 201
    macros = {"protein_g": 5, "fat_g": 2, "carb_g": 15}
    await db.execute(insert(meal_logs).values(
        profile_id=UUID(profile_id), id=uuid4(), day=TODAY, created_at=NOW,
        confirmed_at=NOW, items=[], calories=98, macros=macros,
    ))
    url = f"/profiles/{profile_id}/reports?period=day"
    managed = (await client.get(url, headers=manager)).json()
    assert managed["current"]["totals"]["nutrition"] is None
    assert managed["previous"]["totals"]["nutrition"] is None
    assert managed["days"][0]["nutrition"] is None and managed["days"][0]["weight_kg"] == 71
    own = (await client.get(url, headers=owner)).json()
    assert own["current"]["totals"]["nutrition"]["water_ml"] == 250
    assert own["current"]["totals"]["nutrition"]["consumed_macros"] == macros
    summary = await client.get(f"/profiles/{profile_id}/weekly-summary", headers=manager)
    assert summary.status_code == 200
    assert summary.json()["report"]["current"]["totals"]["nutrition"] is None
    assert summary.json()["nutrition"] is None
    assert summary.json()["garden"] is None and summary.json()["watered_days"] is None
    assert managed["current"]["totals"]["average_calories"] is None
    assert (await client.get(url, headers=stranger)).status_code == 404
    card = "/profiles/me/weekly-card"
    assert (await client.get(card)).status_code == 401
    assert (await client.get(card, headers=owner)).status_code == 200
    for headers in (manager, stranger):
        direct = await client.get(f"/profiles/{profile_id}/weekly-card", headers=headers)
        assert direct.status_code == 404
    # Bỏ qua profile_id: người quản lý nhận thẻ của mình, người lạ chưa có hồ sơ thì 409.
    mine = await client.get(card, headers=manager)
    tried = await client.get(card, headers=manager, params={"profile_id": profile_id})
    assert tried.status_code == 200 and tried.json() == mine.json()
    result = await client.get(card, headers=stranger, params={"profile_id": profile_id})
    assert result.status_code == 409


# nnkienn: tóm tắt Hôm nay trả đúng các trường lịch tập của hồ sơ đăng nhập
@pytest.mark.anyio
async def test_today_brief(auth_case, monkeypatch):
    monkeypatch.setattr(training_plan, "datetime", tracking.datetime)
    client, mail, db = auth_case
    profile_id, headers = await sign_in(client, mail)
    assert (await client.get("/profiles/me/today", headers=headers)).status_code == 409
    await prepare_health(client, profile_id, headers)
    profile_uuid, screening_id, plan_id = UUID(profile_id), uuid4(), uuid4()
    last_week = TODAY - timedelta(days=7)
    await db.execute(insert(screenings).values(
        id=screening_id, profile_id=profile_uuid, answers={},
        result="ok", advice="", created_at=NOW,
    ))
    await db.execute(insert(plans).values(
        id=plan_id, profile_id=profile_uuid, profile_revision=uuid4(), screening_id=screening_id,
        week_start=last_week,
    ))
    await db.execute(insert(plan_sessions).values(id=uuid4(), plan_id=plan_id, day=last_week))
    exercise = WorkoutExercise("push", "demo", "Bài mẫu", "", sets_completed=2)
    await db.execute(insert(workout_logs).values(
        plan_id=plan_id, day=last_week, updated_at=NOW,
        details=workout_schema.dump_python(Workout((exercise,), finished_at=NOW), mode="json"),
    ))
    weighed = await client.put("/weight-logs/2026-03-02", headers=headers, json={"weight_kg": 79.9})
    assert weighed.status_code == 201

    res = await client.get("/profiles/me/today", headers=headers)
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"
    assert res.json() == {
        "day": "2026-03-02", "part_of_day": "evening", "sessions_per_week": 3,
        "streak_weeks": 1, "next_day": None, "week_completed": 0, "week_planned": 0,
    }


# nnkienn: cây thói quen — chỉ tưới khi đủ nước và bữa đã xác nhận, tưới lại không cộng thêm
@pytest.mark.anyio
async def test_habit_tree_watering(auth_case, local_midnight, monkeypatch):
    monkeypatch.setattr(training_plan, "datetime", local_midnight)
    client, mail, db = auth_case
    profile_id, headers = await sign_in(client, mail)
    await prepare_health(client, profile_id, headers)
    tree = await client.get("/habit-tree", headers=headers)
    assert tree.status_code == 200, tree.text
    assert tree.json()["day"] == str(TODAY)
    assert tree.json()["stage"] == "seed" and tree.json()["can_water"] is False
    assert tree.json()["goals"]["workout"] == {"done": False, "state": "pending"}
    assert (await client.post("/habit-tree/water", headers=headers)).status_code == 409

    entry = {"day": str(TODAY), "amount_ml": 2000}
    saved = await client.put(f"/water-logs/{uuid4()}", headers=headers, json=entry)
    assert saved.status_code == 201
    await db.execute(insert(meal_logs).values(
        profile_id=UUID(profile_id), id=uuid4(), day=TODAY, created_at=NOW,
        confirmed_at=NOW, items=[], calories=98, macros={"protein_g": 5, "fat_g": 2, "carb_g": 15},
    ))
    for minutes in (4, 5, 1):
        activity = {"kind": "pickleball", "minutes": minutes}
        logged = await client.post("/activity-logs", headers=headers, json=activity)
        assert logged.status_code == 201
        tree = (await client.get("/habit-tree", headers=headers)).json()
        assert tree["can_water"] is (minutes == 1)
    ready = (await client.get("/habit-tree", headers=headers)).json()
    assert ready["can_water"] is True and ready["mood"] == "waiting"
    watered = await client.post("/habit-tree/water", headers=headers)
    assert watered.status_code == 200, watered.text
    assert watered.json()["stage"] == "sprout" and watered.json()["mood"] == "happy"
    again = await client.post("/habit-tree/water", headers=headers)
    assert again.json()["watered_days"] == 1 and again.json()["can_water"] is False


# nnkienn: ghi ngoài lịch, giới hạn ngày, quyền, tiêu hao và ngân sách ăn
@pytest.mark.anyio
async def test_activity_logs(auth_case):
    client, mail, db = auth_case
    profile, owner = await sign_in(client, mail)
    second, other = await sign_in(client, mail)
    _, unverified = await sign_in(client, mail, verify=False)
    url = "/activity-logs"
    run = {"kind": "running", "minutes": 30, "intensity": "moderate"}
    assert (await client.get(url)).status_code == 401
    assert (await client.post(url, headers=unverified, json=run)).status_code == 403
    await prepare_health(client, profile, owner)
    await prepare_health(client, second, other)
    for invalid in (
        {"minutes": 0}, {"minutes": 601}, {"minutes": 2.5}, {"kind": "invalid"},
        {"intensity": None}, {"kind": "other"}, {"kind": "other", "name": " "},
        {"kind": "other", "name": "a" * 61}, {"name": "abc"}, {"day": "2026-03-03"},
        {"profile_id": second}, {"estimated_kcal": 50},
    ):
        assert (await client.post(url, headers=owner, json=run | invalid)).status_code == 422
    await db.execute(insert(meal_logs).values(
        profile_id=UUID(profile), id=uuid4(), day=TODAY, created_at=NOW,
        confirmed_at=NOW, items=[], calories=400, macros={},
    ))
    await client.put("/weight-logs/2026-03-02", headers=owner, json={"weight_kg": 80})
    before = (await client.get("/meals/today", headers=owner)).json()
    created = await client.post(url, headers=owner, json=run)
    assert created.status_code == 201, created.text
    entry = created.json()
    assert entry["day"] == str(TODAY) and entry["estimated_kcal"] == 270
    path = f"{url}/{entry['id']}"
    assert (await client.get(url + "/today")).status_code == 401
    assert (await client.get(url + "/today", headers=other)).json()["entries"] == []
    assert (await client.get(url, headers=other)).json() == []
    assert (await client.delete(path, headers=other)).status_code == 404
    assert (await client.get(url, headers=owner)).json() == [entry]
    custom = await client.post(url, headers=owner, json={
        "kind": "other", "name": "  Leo núi  ", "minutes": 600, "day": "2026-03-01",
    })
    assert custom.json()["name"] == "Leo núi" and custom.json()["estimated_kcal"] is None
    span = await client.get(url + "?day=2026-03-01&through=2026-03-02", headers=owner)
    assert span.json() == [entry, custom.json()]
    assert (await client.get(url + "?day=2026-03-01", headers=owner)).json() == [custom.json()]
    pickle = {"kind": "pickleball", "minutes": 570, "intensity": "light"}
    saved = (await client.post(url, headers=owner, json=pickle)).json()
    assert saved["intensity"] == "light" and saved["estimated_kcal"] == 432
    today = await client.get(url + "/today", headers=owner)
    assert today.headers["cache-control"] == "no-store"
    today_body = today.json()
    for key, expected in {
        "day": str(TODAY), "minutes": 600, "estimated_kcal": 702, "partial": False,
        "progress": 1, "goal_minutes": 10, "goal_reached": True,
        "entries": (await client.get(url, headers=owner)).json(),
    }.items():
        assert today_body[key] == expected
    assert today_body["options"]["intensities"] == ["light", "moderate", "vigorous"]
    excess = await client.post(url, headers=owner, json={"kind": "pickleball", "minutes": 1})
    assert excess.status_code == 409 and "600" in excess.json()["detail"]
    daily = (await client.get("/meals/today", headers=owner)).json()
    assert daily["expended_calories"] == before["expended_calories"] + 702
    for key in ("calorie_target", "remaining_calories", "has_workout", "protein_shortfall_g"):
        assert daily[key] == before[key]
    summary = (await client.get(f"/profiles/{profile}/weekly-summary", headers=owner)).json()
    assert summary["nutrition"]["days"][0]["expended_calories"] == daily["expended_calories"]
    totals = summary["report"]["current"]["totals"]
    assert totals["active_days"] == 1
    assert totals["activity_minutes"] == summary["report"]["days"][0]["activity_minutes"] == 600
    assert totals["completed_workouts"] == summary["workout_streak_weeks"] == 0
    assert (await client.delete(path, headers=owner)).status_code == 204
    assert (await client.get("/meals/today", headers=owner)).json()["expended_calories"] == (
        before["expended_calories"] + 432
    )
    assert (await client.get(url, headers=owner)).json() == [saved]
    custom_with_level = (await client.post(url, headers=owner, json={
        "kind": "other", "name": "Cầu lông", "minutes": 30, "intensity": "moderate",
    })).json()
    assert custom_with_level["estimated_kcal"] == 137
    after = (await client.get(url + "/today", headers=owner)).json()
    assert after["estimated_kcal"] == 569 and after["minutes"] == 600 and after["partial"] is False
