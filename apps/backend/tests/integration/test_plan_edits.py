from dataclasses import asdict
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession
from test_health_profiles import ANSWERS, MOBILE, PROFILE
from test_meals import prepare_health, sign_in

from app.application.health import profile as health_profile
from app.application.tracking import logs
from app.application.training import today_workout, training_plan
from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.health.models import plan_items

WORKOUT = "/workouts/today"
MONDAY = datetime(2026, 12, 7, 3, tzinfo=UTC)


# nnkienn: giữ thứ Hai theo múi giờ hồ sơ trong các ca chỉnh lịch
@pytest.fixture
def monday(monkeypatch):
    # nnkienn: dùng chung mốc thời gian cho lộ trình, buổi tập và báo cáo
    class Clock(datetime):
        instant = MONDAY

        # nnkienn: trả đúng mốc cho cả UTC và múi giờ địa phương
        @classmethod
        def now(cls, tz=None):
            return cls.instant.astimezone(tz)

    for module in (health_profile, today_workout, training_plan, logs):
        monkeypatch.setattr(module, "datetime", Clock)
    return Clock


# nnkienn: tạo lộ trình từ kho thật và dữ liệu người tập giả
async def make_plan(auth_case):
    client, mail, db = auth_case
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, load_catalog(FIXTURE_DIRECTORY / "exercises.json"))
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    updated = await client.put(f"/profiles/{profile}/health", headers=headers, json={
        **PROFILE, "setting": "home", "equipment": ["wall", "chair", "mat"],
    })
    assert updated.status_code == 204
    screening = await client.post(f"/profiles/{profile}/screening", headers=headers,
                                  json=asdict(ANSWERS))
    assert screening.status_code == 200
    url = f"/plans/{profile}"
    response = await client.post(url, headers=headers)
    assert response.status_code == 200, response.text
    return client, mail, headers, url, response.json()


# nnkienn: chỉ giữ khóa buổi, ngày và phiên bản được backend trả về
async def step(client, headers, view, action, *, preview=False, **extra):
    payload = {
        **{field: view[field] for field in ("plan_id", "day", "revision")},
        "action": action, **extra,
    }
    return await client.post(
        WORKOUT + "/actions", headers=headers, params={"preview": preview}, json=payload,
    )


# nnkienn: dời buổi giữ mã, tránh ngày trùng, ngăn bắt đầu từ bản xem cũ
@pytest.mark.anyio
async def test_reschedule_checks_dates_and_stale_workout(auth_case, monday):
    client, mail, owner, url, plan = await make_plan(auth_case)
    _, other = await sign_in(client, mail)
    first, second, third = plan["sessions"]
    today, next_day = "2026-12-07", "2026-12-08"
    schedule = f"{url}/sessions/{first['id']}/schedule"
    ready = (await client.get(WORKOUT, headers=owner)).json()
    choices = await client.get(schedule, headers=owner)
    assert choices.json()["available_days"] == [
        "2026-12-08", "2026-12-10", "2026-12-12", "2026-12-13",
    ]
    assert (await client.put(schedule, headers=other, json={
        "day": next_day, "revision": 0,
    })).status_code == 404
    for day in (second["day"], "2026-12-06", "2026-12-14"):
        assert (await client.put(schedule, headers=owner, json={
            "day": day, "revision": 0,
        })).status_code == 409
    moved = await client.put(schedule, headers=owner, json={"day": next_day, "revision": 0})
    assert moved.status_code == 200, moved.text
    assert moved.json()["sessions"][0] == {**first, "day": next_day, "status": "upcoming"}
    assert moved.json()["today_session"] is None
    rest_day = (await client.get(WORKOUT, headers=owner)).json()
    assert rest_day["status"] == "rest_day" and rest_day["next"] is None
    upcoming = (await client.get(WORKOUT, headers=owner, params={"preview": True})).json()
    assert rest_day["pull_forward_session_id"] == upcoming["pull_forward_session_id"] == first["id"]
    assert upcoming["revision"] == 1
    assert upcoming["preview"] is None and upcoming["day"] == today
    assert upcoming["next"]["day"] == next_day
    preview = upcoming["next"]["preview"]
    assert (preview["setting"], preview["session_number"], preview["session_count"]) == (
        "home", 1, 3,
    )
    assert [item["exercise_id"] for item in preview["exercises"]] == [
        item["exercise_id"] for item in first["items"] if item["exercise_id"]
    ]

    second_schedule = f"{url}/sessions/{second['id']}/schedule"
    new = await client.put(second_schedule, headers=owner, json={"day": today, "revision": 1})
    assert new.status_code == 200 and new.json()["today_session"]["id"] == second["id"]
    assert (await step(client, owner, ready, "start")).status_code == 409
    refreshed = (await client.get(WORKOUT, headers=owner)).json()
    assert refreshed["revision"] == 2
    active = await step(client, owner, refreshed, "start")
    assert active.status_code == 200 and active.json()["revision"] == 3

    # Một buổi khác đổi ngày trong khi buổi hôm nay vẫn có thể ghi tiếp.
    third_schedule = f"{url}/sessions/{third['id']}/schedule"
    assert (await client.put(third_schedule, headers=owner, json={
        "day": "2026-12-13", "revision": 2,
    })).status_code == 200
    assert (await step(client, owner, active.json(), "record_set")).status_code == 200
    assert (await client.put(second_schedule, headers=owner, json={
        "day": "2026-12-10", "revision": 3,
    })).status_code == 409


# nnkienn: dùng mã và phiên bản từ màn hôm nay, kiểm lại sàng lọc trước khi dời
@pytest.mark.anyio
@pytest.mark.parametrize("screening", ["ok", "caution", "stop"])
async def test_pull_forward(auth_case, monday, screening):
    client, _, owner, url, plan = await make_plan(auth_case)
    base = "/profiles/" + url.removeprefix("/plans/")
    if screening == "caution":
        monday.instant = MONDAY.replace(minute=1)
        await client.post(base + "/screening", headers=owner, json={
            **asdict(ANSWERS), "takes_medication": True,
        })
        plan = (await client.post(url, headers=owner)).json()
        assert plan["screening"] == "caution"
    monday.instant = datetime(2026, 12, 8, 3, tzinfo=UTC)
    view = (await client.get(WORKOUT + "?preview=true", headers=owner)).json()
    tree = (await client.get("/habit-tree", headers=owner)).json()
    assert tree["goals"]["workout"] == {"done": True, "state": "rest_day"}
    target = view["pull_forward_session_id"]
    assert target == plan["sessions"][1]["id"]
    if screening == "stop":
        await client.post(base + "/screening", headers=owner, json={
            **asdict(ANSWERS), "chest_pain": True,
        })
    moved = await client.put(f"{url}/sessions/{target}/schedule", headers=owner, json={
        "revision": view["revision"], "day": view["day"],
    })
    current = (await client.get(WORKOUT + "?preview=true", headers=owner)).json()
    assert current["pull_forward_session_id"] is None
    if screening == "stop":
        tree = (await client.get("/habit-tree", headers=owner)).json()
        assert tree["goals"]["workout"] == {"done": True, "state": "screening"}
        assert current["completion"] is None and current["primary_action"] is None
        assert moved.status_code == 409 and current["status"] == "stopped"
        assert current["next"] is None
    else:
        assert moved.status_code == 200 and current["status"] == "ready"
        assert moved.json()["today_session"]["id"] == target
        assert len(moved.json()["sessions"]) == len(plan["sessions"])
        assert current["preview"]["exercises"] == view["next"]["preview"]["exercises"]


# nnkienn: nghỉ rồi đổi ý vẫn kéo được buổi kế tiếp kể cả khi tuần kín lịch
@pytest.mark.anyio
@pytest.mark.parametrize("full", [False, True])
async def test_pull_forward_after_skip(auth_case, monday, full):
    client, _, owner, url, plan = await make_plan(auth_case)
    if full:
        base = "/profiles/" + url.removeprefix("/plans/")
        saved = await client.put(base + "/health", headers=owner, json={
            **PROFILE, "setting": "home", "equipment": ["wall", "chair", "mat"],
            "sessions_per_week": 7,
        })
        assert saved.status_code == 204
        plan = (await client.post(url, headers=owner)).json()
        assert not plan["available_days"]
    first, second = plan["sessions"][:2]
    skipped = await client.put(f"{url}/sessions/{first['id']}/rest", headers=owner, json={
        "skipped": True, "revision": plan["revision"],
    })
    assert skipped.status_code == 200
    view = (await client.get(WORKOUT + "?preview=true", headers=owner)).json()
    assert view["status"] == "skipped" and view["pull_forward_session_id"] == second["id"]
    schedule = f"{url}/sessions/{second['id']}/schedule"
    payload = {"day": view["day"], "revision": view["revision"]}
    moved = await client.put(schedule, headers=owner, json=payload)
    assert moved.status_code == 200, moved.text
    assert moved.json() == (await client.get(url, headers=owner)).json()
    sessions = moved.json()["sessions"]
    assert len(sessions) == len(plan["sessions"])
    assert sessions[0]["id"] == second["id"] and sessions[0]["status"] == "today"
    assert sessions[1]["id"] == first["id"] and sessions[1]["status"] == "upcoming"
    assert sessions[1]["items"] == first["items"] and sessions[1]["day"] == second["day"]
    assert (await client.put(schedule, headers=owner, json=payload)).status_code == 409
    ready = (await client.get(WORKOUT, headers=owner)).json()
    assert ready["status"] == "ready" and ready["pull_forward_session_id"] is None


# nnkienn: không gợi ý buổi kế tiếp khi dừng vì an toàn
@pytest.mark.anyio
@pytest.mark.parametrize("status", ["complete", "ended", "stopped", "no_exercises"])
async def test_next_workout_for_terminal_or_empty_session(auth_case, monday, status):
    client, _, owner, url, plan = await make_plan(auth_case)
    options = {"headers": owner, "params": {"preview": True}}
    ready = (await client.get(WORKOUT, **options)).json()
    assert ready["status"] == "ready" and ready["next"] is None
    if status == "no_exercises":
        async with (
            AsyncSession(auth_case[2], join_transaction_mode="create_savepoint") as db,
            db.begin(),
        ):
            await db.execute(update(plan_items).where(
                plan_items.c.session_id == UUID(plan["today_session"]["id"]),
            ).values(exercise_id=None))
    else:
        view = (await step(client, owner, ready, "start")).json()
        if status == "stopped":
            result = await step(client, owner, view, "report_pain", preview=True, pain="ongoing")
        else:
            if status == "complete":
                view = (await step(client, owner, view, "record_set")).json()
            for _ in ready["preview"]["exercises"]:
                view = (await step(client, owner, view, "next")).json()
            result = await step(client, owner, view, "finish", preview=True,
                                effort=2 if status == "complete" else None)
        assert result.status_code == 200, result.text
        if status == "stopped":
            assert result.json()["next"] is None
        else:
            assert result.json()["next"]["day"] == plan["sessions"][1]["day"]
    today = (await client.get(WORKOUT, **options)).json()
    assert today["status"] == status
    assert today["pull_forward_session_id"] is None
    assert today["preview"] == (ready["preview"] if status == "ended" else None)
    if status == "ended":
        assert result.json()["preview"] == today["preview"]
        assert today["primary_action"] == "start"
        assert today["completion"]["next_session"] == today["next"]
    if status == "stopped":
        tree = (await client.get("/habit-tree", headers=owner)).json()
        assert tree["goals"]["workout"] == {"done": True, "state": "stopped"}
        brief = (await client.get("/profiles/me/today", headers=owner)).json()
        assert brief["next_day"] is None and brief["week_completed"] == 0
        assert today["completion"] is None and today["primary_action"] is None
        assert today["next"] is None
    else:
        assert today["next"]["day"] == plan["sessions"][1]["day"]

    current = (await client.get(url, headers=owner)).json()
    terminal = {"complete": "done", "ended": "ended"}
    assert current["today_session"]["status"] == terminal.get(status, "today")
    if status == "ended":
        profile = url.removeprefix("/plans/")
        brief = (await client.get("/profiles/me/today", headers=owner)).json()
        assert brief["week_completed"] == brief["streak_weeks"] == 0
        summary = (await client.get(f"/profiles/{profile}/weekly-summary", headers=owner)).json()
        assert summary["report"]["current"]["totals"]["completed_workouts"] == 0
        assert summary["workout_streak_weeks"] == 0
        tree = (await client.get("/habit-tree", headers=owner)).json()
        assert not tree["goals"]["workout"]["done"] and not tree["can_water"]
        assert (await client.post("/habit-tree/water", headers=owner)).status_code == 409
        assert not current["today_session"]["can_reschedule"]
    if status == "complete":
        assert today["completion"]["highlight"]["kind"] == "first_workout"
        assert today["completion"]["completed_exercises"] == 1
        monday.instant = MONDAY.replace(minute=1)
        base = "/profiles/" + url.removeprefix("/plans/")
        await client.post(base + "/screening", headers=owner, json=asdict(ANSWERS))
        rebuilt = (await client.post(url, headers=owner)).json()
        assert rebuilt["id"] != plan["id"]
        after = (await client.get(WORKOUT, **options)).json()
        assert after["status"] == "complete" and after["completed_sets"] == today["completed_sets"]
        assert after["pull_forward_session_id"] is None
        assert (await step(client, owner, after, "start")).status_code == 409
    assert current["sessions"][0]["status"] == current["today_session"]["status"]
    monday.instant = datetime(2026, 12, 9, 18, tzinfo=UTC)
    later = (await client.get(url, headers=owner)).json()
    assert [session["status"] for session in later["sessions"]] == [
        terminal.get(status, "missed"), "missed", "upcoming",
    ]
    assert later["today_session"] is None
    profile = url.removeprefix("/plans/")
    report = await client.get(f"/profiles/{profile}/reports", headers=owner,
                              params={"period": "week"})
    assert report.status_code == 200, report.text
    assert {day["day"] for day in report.json()["days"] if day["completed_workouts"]} == {
        session["day"] for session in later["sessions"] if session["status"] == "done"
    }


# nnkienn: thay bài đã lên lịch rồi đổi bài giữa buổi mà vẫn giữ hiệp và thời gian nghỉ
@pytest.mark.anyio
async def test_replace_planned_and_active_exercises(auth_case, monday):
    client, _, owner, url, plan = await make_plan(auth_case)
    session = plan["today_session"]
    item = session["items"][0]
    slot = f"{url}/sessions/{session['id']}/exercises/{item['position']}"
    suggestions = await client.get(slot + "/alternatives", headers=owner)
    assert suggestions.status_code == 200 and suggestions.headers["cache-control"] == "no-store"
    choices = suggestions.json()["alternatives"]
    assert choices and all(choice["pattern"] == item["pattern"] for choice in choices)
    assert item["exercise_id"] not in {choice["exercise_id"] for choice in choices}
    assert (await client.put(slot, headers=owner, json={
        "exercise_id": "leg-press", "revision": 0,
    })).status_code == 409
    alternative = choices[0]["exercise_id"]
    replaced = await client.put(slot, headers=owner, json={
        "exercise_id": alternative, "revision": 0,
    })
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["today_session"]["items"][0]["exercise_id"] == alternative
    assert (await client.put(slot, headers=owner, json={
        "exercise_id": item["exercise_id"], "revision": 0,
    })).status_code == 409
    assert (await client.get(url, headers=owner)).json() == replaced.json()

    ready = (await client.get(WORKOUT, headers=owner)).json()
    started = await step(client, owner, ready, "start")
    assert started.json()["exercise"]["exercise_id"] == alternative
    logged = (await step(client, owner, started.json(), "record_set", preview=True, reps=9)).json()
    assert logged["preview"]["exercises"][0]["exercise_id"] == alternative
    assert logged["next"] is None
    resumed = await client.get(WORKOUT, headers=owner, params={"preview": True})
    assert resumed.json() == logged
    options = (await client.get(WORKOUT + "/alternatives", headers=owner)).json()
    assert options["revision"] == logged["revision"]
    exercise = options["alternatives"][0]["exercise_id"]
    edited = await step(client, owner, logged, "swap_exercise", preview=True, exercise_id=exercise)
    assert edited.status_code == 200, edited.text
    state = edited.json()
    assert state["exercise"]["exercise_id"] == exercise and state["swapped"]
    assert state["completed_sets"] == 1 and state["exercise"]["sets_completed"] == 0
    assert state["status"] == "rest" and state["rest_started_at"] == logged["rest_started_at"]
    assert state["preview"]["exercises"][0]["exercise_id"] == exercise
    old = await client.get(f"/exercises/{alternative}", headers=owner)
    assert old.json()["personal_record"]["reps"] == 9
    new = await client.get(f"/exercises/{exercise}", headers=owner)
    assert new.json()["personal_record"] is None
    stale = await step(client, owner, logged, "swap_exercise", exercise_id=exercise)
    assert stale.status_code == 409
    assert (await client.get(WORKOUT, headers=owner)).json() == {**state, "preview": None}
    assert (await client.get(slot + "/alternatives", headers=owner)).status_code == 409
    assert not (await client.get(url, headers=owner)).json()["today_session"]["editable"]


# nnkienn: phiên ghép thiết bị của hồ sơ không có email vẫn ghi và đọc lại được hiệp tập
@pytest.mark.anyio
async def test_managed_profile_session_can_record_set(auth_case, monday):
    client, mail, db = auth_case
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, load_catalog(FIXTURE_DIRECTORY / "exercises.json"))
    _, manager = await sign_in(client, mail)
    root = "/auth/managed-profiles"
    created = await client.post(root, headers=manager, json={"display_name": "Bác Hoa"})
    assert created.status_code == 201
    profile_id = created.json()["id"]

    base = f"/profiles/{profile_id}"
    status = (await client.get(f"{base}/health", headers=manager)).json()
    assert created.json()["awaiting_consent"]
    assert (await client.get(root, headers=manager)).json()[0]["awaiting_consent"]
    assert (await client.put(f"{base}/health-consent", headers=manager, json={
        "version": status["consent_version"],
    })).status_code == 404
    assert (await client.put(f"{base}/health", headers=manager, json=PROFILE)).status_code == 409
    assert (await client.post(
        f"{base}/screening", headers=manager, json=asdict(ANSWERS),
    )).status_code == 409
    invite = await client.post(f"{root}/{profile_id}/invite", headers=manager)
    assert invite.status_code == 200
    login = await client.post("/auth/managed-login", headers=MOBILE, json={
        "code": invite.json()["qr_token"],
    })
    assert login.status_code == 200
    session = login.json()
    assert session["managed_profile"] is True and session["profile_id"] == profile_id
    headers = {"Authorization": f"Bearer {session['access_token']}"}
    assert (await client.get(f"{base}/health", headers=headers)).json()["stage"] == "consent"
    consent = await client.put(f"{base}/health-consent", headers=headers, json={
        "version": status["consent_version"],
    })
    assert consent.status_code == 204
    assert not (await client.get(root, headers=manager)).json()[0]["awaiting_consent"]
    saved = await client.put(f"{base}/health", headers=manager, json={
        **PROFILE, "setting": "home", "equipment": ["wall", "chair", "mat"],
    })
    assert saved.status_code == 204
    screened = await client.post(f"{base}/screening", headers=manager, json=asdict(ANSWERS))
    assert screened.status_code == 200
    assert (await client.post(f"/plans/{profile_id}", headers=manager)).status_code == 200

    ready = (await client.get(WORKOUT, headers=headers)).json()
    started = await step(client, headers, ready, "start")
    assert started.status_code == 200
    recorded = await step(client, headers, started.json(), "record_set")
    assert recorded.status_code == 200 and recorded.json()["completed_sets"] == 1
    assert (await client.get(WORKOUT, headers=headers)).json() == recorded.json()
    data = (await client.get(f"{base}/data", headers=headers)).json()
    assert data["plans"] and data["plan_sessions"] and data["plan_items"] and data["workout_logs"]
    assert data["screenings"] and data["profile"]["display_name"] == "Bác Hoa"
    fresh = await client.post(f"{root}/{profile_id}/invite", headers=manager)
    proof = {"code": fresh.json()["code"]}
    assert (await client.post(
        f"{base}/withdraw-consent", headers=headers, json=proof,
    )).status_code == 204
    assert (await client.post("/auth/managed-login", headers=MOBILE, json=proof)).status_code == 401
    assert (await client.get(root, headers=manager)).json()[0]["awaiting_consent"]
    empty = (await client.get(f"{base}/data", headers=headers)).json()
    assert empty.pop("profile") == data["profile"] and not any(empty.values())


# nnkienn: sửa mốc tải, thêm, đổi thứ tự và bỏ bài của buổi sắp tới
@pytest.mark.anyio
async def test_edit_session_items(auth_case, monday):
    client, mail, owner, url, plan = await make_plan(auth_case)
    _, other = await sign_in(client, mail)
    assert all(item["editable"] for item in plan["sessions"])
    session = plan["sessions"][1]
    base = f"{url}/sessions/{session['id']}"
    ids = [item["exercise_id"] for item in session["items"]]

    load = {"sets": 3, "rep_min": 8, "rep_max": 12}
    assert (await client.put(base + "/exercises/0/prescription", headers=owner, json={
        **load, "rep_max": 25, "revision": 0,
    })).status_code == 422
    assert (await client.put(base + "/exercises/0/prescription", headers=other, json={
        **load, "revision": 0,
    })).status_code == 404
    edited = await client.put(base + "/exercises/0/prescription", headers=owner, json={
        **load, "revision": 0,
    })
    assert edited.status_code == 200, edited.text
    assert edited.json()["sessions"][1]["items"][0]["prescription"] == {
        **load, "weight_kg": None, "weight_step_kg": 0,
    }

    options = (await client.get(base + "/additions", headers=owner)).json()
    assert options["revision"] == 1 and options["alternatives"]
    choice = options["alternatives"][0]["exercise_id"]
    assert choice not in ids
    added = await client.post(base + "/exercises", headers=owner, json={
        "exercise_id": choice, "revision": 1,
    })
    assert added.status_code == 200, added.text
    ids.append(choice)
    assert [item["exercise_id"] for item in added.json()["sessions"][1]["items"]] == ids
    assert (await client.post(base + "/exercises", headers=owner, json={
        "exercise_id": choice, "revision": 2,
    })).status_code == 409

    order = list(reversed(range(len(ids))))
    assert (await client.put(base + "/order", headers=owner, json={
        "positions": order[1:], "revision": 2,
    })).status_code == 409
    moved = await client.put(base + "/order", headers=owner, json={
        "positions": order, "revision": 2,
    })
    assert moved.status_code == 200, moved.text
    items = moved.json()["sessions"][1]["items"]
    assert [item["exercise_id"] for item in items] == ids[::-1]
    assert [item["position"] for item in items] == list(range(len(ids)))
    assert items[-1]["prescription"]["sets"] == 3

    revision = 3
    for _ in range(len(ids) - 1):
        removed = await client.delete(base + "/exercises/0", headers=owner,
                                      params={"revision": revision})
        assert removed.status_code == 200, removed.text
        revision += 1
    assert (await client.delete(base + "/exercises/0", headers=owner,
                                params={"revision": revision})).status_code == 409
    assert (await client.get(url, headers=owner)).json() == removed.json()


# nnkienn: buổi lỡ có thể dời tới ngày trống nhưng không sửa được bài của ngày qua
@pytest.mark.anyio
@pytest.mark.parametrize("destination", ["2026-12-08", "2026-12-10"])
async def test_move_missed_session(auth_case, monday, destination):
    client, _, owner, url, plan = await make_plan(auth_case)
    monday.instant = datetime(2026, 12, 8, 3, tzinfo=UTC)
    first = (await client.get(url, headers=owner)).json()["sessions"][0]
    assert first["status"] == "missed" and first["can_reschedule"] and not first["editable"]
    path = f"{url}/sessions/{first['id']}"
    slot = path + "/exercises/0"
    assert (await client.get(slot + "/alternatives", headers=owner)).status_code == 409
    assert (await client.put(slot + "/prescription", headers=owner, json={
        "sets": 2, "rep_min": 6, "rep_max": 8, "revision": 0,
    })).status_code == 409
    schedule = path + "/schedule"
    options = (await client.get(schedule, headers=owner)).json()
    assert destination in options["available_days"]
    for invalid in (first["day"], plan["sessions"][1]["day"], "2026-12-14"):
        assert (await client.put(schedule, headers=owner, json={
            "day": invalid, "revision": 0,
        })).status_code == 409
    moved = await client.put(schedule, headers=owner, json={"day": destination, "revision": 0})
    assert moved.status_code == 200
    session = next(s for s in moved.json()["sessions"] if s["id"] == first["id"])
    assert session["day"] == destination and session["items"] == first["items"]
    assert session["editable"] and moved.json()["revision"] == 1


# nnkienn: không tạo ngày lỡ giả kể cả khi chỉ còn một ngày trong tuần
@pytest.mark.anyio
@pytest.mark.parametrize(("day", "count"), [(9, 3), (12, 2), (13, 1)])
async def test_plan_starts_today(auth_case, monday, day, count):
    monday.instant = datetime(2026, 12, day, 3, tzinfo=UTC)
    client, _, owner, url, plan = await make_plan(auth_case)
    assert plan["week_start"] == "2026-12-07"
    assert plan["today_session"]["day"] == f"2026-12-{day:02}"
    assert len({s["day"] for s in plan["sessions"]}) == count
    assert all(s["status"] in ("today", "upcoming") for s in plan["sessions"])
    assert (await client.get(url, headers=owner)).json() == plan


# nnkienn: nghỉ đúng buổi, tránh nhắc lại, chặn sửa và giới hạn ngày hoàn tác
@pytest.mark.anyio
async def test_skip_session(auth_case, monday):
    client, mail, owner, url, plan = await make_plan(auth_case)
    _, other = await sign_in(client, mail)
    first, second, third = plan["sessions"]
    path = f"{url}/sessions/{first['id']}"
    rest = path + "/rest"
    ready = (await client.get(WORKOUT, headers=owner)).json()
    skip = {"skipped": True, "revision": 0}
    assert (await client.put(rest, headers=other, json=skip)).status_code == 404
    response = await client.put(rest, headers=owner, json=skip)
    assert response.status_code == 200, response.text
    session = response.json()["today_session"]
    assert session["status"] == "skipped" and session["can_undo_skip"]
    assert not session["editable"] and not session["can_reschedule"]
    assert (await client.get(path + "/schedule", headers=owner)).status_code == 409
    assert (await step(client, owner, ready, "start")).status_code == 409
    future = f"{url}/sessions/{second['id']}/rest"
    assert (await client.put(future, headers=owner, json=skip)).status_code == 409
    saved = await client.put(future, headers=owner, json={**skip, "revision": 1})
    assert saved.status_code == 200
    view = (await client.get(WORKOUT + "?preview=true", headers=owner)).json()
    assert view["status"] == "skipped" and view["next"]["day"] == third["day"]
    tree = (await client.get("/habit-tree", headers=owner)).json()
    assert tree["goals"]["workout"] == {"done": True, "state": "skipped"}
    brief = (await client.get("/profiles/me/today", headers=owner)).json()
    assert brief["next_day"] == third["day"] and brief["week_completed"] == 0
    undo = await client.put(rest, headers=owner, json={"skipped": False, "revision": 2})
    assert undo.json()["today_session"] == plan["today_session"]
    assert (await step(client, owner, ready, "start")).status_code == 409
    ready = (await client.get(WORKOUT, headers=owner)).json()
    assert (await step(client, owner, ready, "start")).status_code == 200
    assert (await client.put(rest, headers=owner, json={**skip, "revision": 3})).status_code == 409
    monday.instant = MONDAY.replace(day=8)
    late = await client.put(future, headers=owner, json={"skipped": False, "revision": 3})
    assert late.status_code == 409
    monday.instant = MONDAY.replace(day=10)
    previous = (await client.get(url, headers=owner)).json()["sessions"][1]
    assert previous["status"] == "skipped" and not previous["can_undo_skip"]


# nnkienn: kỷ lục chỉ lấy hiệp có số thật, đúng hồ sơ và đúng tuần lập kỷ lục
@pytest.mark.anyio
async def test_personal_records(auth_case, monday):
    client, mail, owner, url, _ = await make_plan(auth_case)
    _, other = await sign_in(client, mail)
    profile = url.replace("/plans/", "/profiles/")
    ready = (await client.get(WORKOUT, headers=owner)).json()
    current = (await step(client, owner, ready, "start")).json()
    first = current["exercise"]["exercise_id"]
    path = f"/exercises/{first}"
    assert (await client.get(path, headers=owner)).json()["personal_record"] is None
    for reps, weight in [(5, 13), (8, 10), (4, 20)]:
        logged = await step(client, owner, current, "record_set", reps=reps, weight_kg=weight)
        assert logged.status_code == 200, logged.text
        assert logged.json()["exercise"]["prescription"] is None
        current = (await step(client, owner, logged.json(), "resume")).json()
    current = (await step(client, owner, current, "next")).json()
    second = current["exercise"]["exercise_id"]
    for reps in (11, 8):
        logged = await step(client, owner, current, "record_set", reps=reps)
        current = (await step(client, owner, logged.json(), "resume")).json()
    while current["status"] == "exercise":
        current = (await step(client, owner, current, "next")).json()
    assert (await step(client, owner, current, "finish", effort=2)).status_code == 200
    detail = await client.get(path, headers=owner)
    assert detail.headers["cache-control"] == "no-store"
    record = detail.json()["personal_record"]
    assert record["weight_kg"] == 10 and record["reps"] == 8 and record["day"] == ready["day"]
    history = (await client.get(path + "/history", headers=owner)).json()
    assert history["metric"] == "estimated_1rm" and history["personal_record"] == record
    point, = history["points"]
    assert (point["weight_kg"], point["reps"]) == (20, 4)
    assert point["estimated_1rm"] == point["value"] == 22.7
    assert (await client.get(path + "/history", headers=other)).status_code == 409
    await prepare_health(client, (await client.get("/profiles/me", headers=other)).json()["id"],
                         other)
    assert (await client.get(path + "/history", headers=other)).json()["points"] == []
    assert (await client.get(path, headers=other)).json()["personal_record"] is None
    report = (await client.get(profile + "/reports", headers=owner)).json()
    records = {item["exercise_id"]: item for item in report["new_records"]}
    assert len(records) == 2 and records[first] == record
    assert records[second]["reps"] == 11 and records[second]["weight_kg"] is None
    monday.instant = MONDAY.replace(day=14)
    summary = (await client.get(profile + "/weekly-summary", headers=owner)).json()
    assert summary["report"]["new_records"] == []
    previous = await client.get(profile + "/weekly-summary?day=2026-12-07", headers=owner)
    assert previous.json()["report"]["new_records"] == report["new_records"]
    assert (await client.post(url, headers=owner)).status_code == 200
    ready = (await client.get(WORKOUT, headers=owner)).json()
    current = (await step(client, owner, ready, "start")).json()
    last = current["exercise"]["previous_sets"]
    assert last == [{"reps": 5, "weight_kg": 13}, {"reps": 8, "weight_kg": 10},
                    {"reps": 4, "weight_kg": 20}]
    for entry in last:
        logged = await step(client, owner, current, "record_set",
                            reps=entry["reps"] + 1, weight_kg=entry["weight_kg"])
        assert logged.json()["exercise"]["previous_sets"] == last
        current = (await step(client, owner, logged.json(), "resume")).json()
    while current["status"] == "exercise":
        current = (await step(client, owner, current, "next")).json()
    done = (await step(client, owner, current, "finish", effort=2)).json()
    highlight = done["completion"]["highlight"]
    assert highlight["kind"] == "beat_previous" and highlight["previous_sets"] == last
    assert highlight["exercise_id"] == first and highlight["previous_day"] == "2026-12-07"
    assert [item["reps"] for item in highlight["sets"]] == [6, 9, 5]


# nnkienn: kết thúc tại bài đang tập hoặc đang nghỉ, giữ hiệp và kiểm tra khi tải lại
@pytest.mark.anyio
@pytest.mark.parametrize(("recorded", "move_on"), [(False, False), (True, False), (True, True)])
async def test_end_early(auth_case, monday, recorded, move_on):
    client, _, owner, url, plan = await make_plan(auth_case)
    ready = (await client.get(WORKOUT, headers=owner)).json()
    assert ready["primary_action"] == "start"
    view = (await step(client, owner, ready, "start")).json()
    count = view["exercise_count"]
    assert view["untrained_count"] == count and view["primary_action"] == "record_set"
    if move_on:
        activity = await client.post("/activity-logs", headers=owner, json={
            "kind": "walking", "minutes": 10, "intensity": "light",
        })
        assert activity.status_code == 201
    if recorded:
        view = (await step(client, owner, view, "record_set", reps=8, weight_kg=5)).json()
        assert view["remaining_sets"] is None and not view["exercise"]["needs_initial_load"]
        if move_on:
            view = (await step(client, owner, view, "next")).json()
    assert (await step(client, owner, view, "end_early", reps=4)).status_code == 422
    result = await step(client, owner, view, "end_early")
    assert result.status_code == 200, result.text
    assert (await step(client, owner, view, "end_early")).status_code == 409
    saved = (await client.get(WORKOUT, headers=owner)).json()
    assert saved == result.json()
    assert saved["status"] == ("complete" if recorded else "ended")
    assert saved["untrained_count"] == count - int(recorded)
    assert saved["primary_action"] == (None if recorded else "start")
    assert saved["preview"] is None
    reopened = (await client.get(WORKOUT + "?preview=true", headers=owner)).json()
    if recorded:
        assert reopened["preview"] is None
    else:
        assert len(reopened["preview"]["exercises"]) == count
        assert reopened["preview"]["exercises"][0]["exercise_id"] == view["exercise"]["exercise_id"]
    assert saved["rest_started_at"] is None
    summary = saved["completion"]
    assert summary["completed_exercises"] == summary["completed_sets"] == int(recorded)
    assert summary["ended_early"] and summary["week_completed"] == int(recorded)
    assert summary["week_planned"] == len(plan["sessions"])
    assert summary["next_session"] == saved["next"]
    assert saved["next"]["day"] == plan["sessions"][1]["day"]
    assert summary["highlight"]["kind"] == ("ended_early" if recorded else "none")
    change = "workout_goal_completed" if recorded and not move_on else "none"
    assert summary["garden_change"] == change
    tree = (await client.get("/habit-tree", headers=owner)).json()
    assert tree["goals"]["workout"]["done"] is recorded
    profile = url.removeprefix("/plans/")
    report = await client.get(f"/profiles/{profile}/reports", headers=owner,
                              params={"period": "week"})
    totals = report.json()["current"]["totals"]
    assert totals["completed_workouts"] == totals["partial_workouts"] == int(recorded)
    retry = await step(client, owner, saved, "start")
    if recorded:
        assert retry.status_code == 409
    else:
        assert retry.status_code == 200, retry.text
        assert retry.json()["exercise_number"] == 1
        assert (await step(client, owner, saved, "start")).status_code == 409
        logged = (await step(client, owner, retry.json(), "record_set", reps=8)).json()
        final = (await step(client, owner, logged, "end_early")).json()
        assert final["completion"]["week_completed"] == 1


# nnkienn: chọn bài tính giây, ghi trùng sau mất phản hồi và giữ kỷ lục ngoài 12 tuần
@pytest.mark.anyio
async def test_timed_workout(auth_case, monday):
    client, _, owner, url, plan = await make_plan(auth_case)
    base = f"{url}/sessions/{plan['today_session']['id']}"
    options = (await client.get(base + "/additions", headers=owner)).json()
    timed = next(item for item in options["alternatives"] if item["prescription"])
    key = timed["exercise_id"]
    result = await client.post(base + "/exercises", headers=owner, json={
        "revision": plan["revision"], "exercise_id": key,
    })
    assert result.json()["today_session"]["items"][-1]["prescription"]["hold_seconds"] == 10
    path = f"/exercises/{key}/history"
    assert (await client.get(path, headers=owner)).json()["points"] == []
    ready = (await client.get(WORKOUT, headers=owner)).json()
    view = (await step(client, owner, ready, "start")).json()
    assert (await step(client, owner, view, "record_set", seconds=8)).status_code == 409
    while view["exercise"]["exercise_id"] != key:
        view = (await step(client, owner, view, "next")).json()
    assert not view["exercise"]["needs_initial_load"]
    assert (await step(client, owner, view, "record_set", reps=8)).status_code == 409
    for extra in ({"seconds": 0}, {"seconds": 1, "reps": 5}, {"seconds": 5, "weight_kg": 10}):
        assert (await step(client, owner, view, "record_set", **extra)).status_code == 422
    payload = {"seconds": 15, "client_id": str(uuid4())}
    logged = (await step(client, owner, view, "record_set", **payload)).json()
    assert logged["completed_sets"] == 1
    assert (await step(client, owner, view, "record_set", **payload)).json() == logged
    resumed = (await step(client, owner, logged, "resume")).json()
    assert (await step(client, owner, resumed, "record_set", **payload)).json() == resumed
    second = (await step(client, owner, resumed, "record_set", seconds=16)).json()
    done = (await step(client, owner, second, "end_early", effort=1)).json()
    record, = done["completion"]["new_records"]
    assert record["seconds"] == 16
    detail = await client.get(f"/exercises/{key}", headers=owner)
    assert detail.json()["personal_record"] == record
    profile = url.replace("/plans/", "/profiles/")
    report = (await client.get(profile + "/reports", headers=owner)).json()
    assert report["new_records"] == [record]
    response = await client.get(path, headers=owner)
    assert response.headers["cache-control"] == "no-store"
    history = response.json()
    assert history["personal_record"] == record and history["metric"] == "seconds"
    point, = history["points"]
    assert point["seconds"] == point["value"] == 16 and point["estimated_1rm"] is None
    assert (await step(client, owner, view, "record_set", **payload)).json() == done
    assert done["completed_sets"] == 2
    monday.instant = MONDAY.replace(year=2027)
    old = (await client.get(path, headers=owner)).json()
    assert old["points"] == [] and old["personal_record"] == record
