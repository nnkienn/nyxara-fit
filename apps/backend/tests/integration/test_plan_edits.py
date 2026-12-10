from dataclasses import asdict
from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession
from test_health_profiles import ANSWERS, MOBILE, PROFILE
from test_meals import prepare_health, sign_in

from app.application.health import profile as health_profile
from app.application.training import today_workout, training_plan
from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog

MONDAY = datetime(2026, 12, 7, 3, tzinfo=UTC)
WORKOUT = "/workouts/today"


# nnkienn: giữ thứ Hai theo múi giờ hồ sơ trong các ca chỉnh lịch
@pytest.fixture
def monday(monkeypatch):
    # nnkienn: chỉ cố định thời gian của luồng lịch và buổi tập
    class Monday(datetime):
        # nnkienn: trả đúng mốc cho cả UTC và múi giờ địa phương
        @classmethod
        def now(cls, tz=None):
            return MONDAY.astimezone(tz)

    for module in (health_profile, today_workout, training_plan):
        monkeypatch.setattr(module, "datetime", Monday)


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
async def step(client, headers, view, action, **extra):
    return await client.post(WORKOUT + "/actions", headers=headers, json={
        **{field: view[field] for field in ("plan_id", "day", "revision")},
        "action": action, **extra,
    })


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
    assert moved.json()["sessions"][0] == {**first, "day": next_day}
    assert moved.json()["today_session"] is None
    assert (await client.get(WORKOUT, headers=owner)).json()["status"] == "rest_day"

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
    logged = (await step(client, owner, started.json(), "record_set")).json()
    options = (await client.get(WORKOUT + "/alternatives", headers=owner)).json()
    assert options["revision"] == logged["revision"]
    exercise = options["alternatives"][0]["exercise_id"]
    edited = await step(client, owner, logged, "swap_exercise", exercise_id=exercise)
    assert edited.status_code == 200, edited.text
    state = edited.json()
    assert state["exercise"]["exercise_id"] == exercise and state["swapped"]
    assert state["completed_sets"] == 1 and state["exercise"]["sets_completed"] == 0
    assert state["status"] == "rest" and state["rest_started_at"] == logged["rest_started_at"]
    stale = await step(client, owner, logged, "swap_exercise", exercise_id=exercise)
    assert stale.status_code == 409
    assert (await client.get(WORKOUT, headers=owner)).json() == state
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
    consent = await client.put(f"{base}/health-consent", headers=manager, json={
        "version": status["consent_version"],
    })
    assert consent.status_code == 204
    saved = await client.put(f"{base}/health", headers=manager, json={
        **PROFILE, "setting": "home", "equipment": ["wall", "chair", "mat"],
    })
    assert saved.status_code == 204
    screened = await client.post(f"{base}/screening", headers=manager, json=asdict(ANSWERS))
    assert screened.status_code == 200
    assert (await client.post(f"/plans/{profile_id}", headers=manager)).status_code == 200

    invite = await client.post(f"{root}/{profile_id}/invite", headers=manager)
    assert invite.status_code == 200
    login = await client.post("/auth/managed-login", headers=MOBILE, json={
        "code": invite.json()["qr_token"],
    })
    assert login.status_code == 200
    session = login.json()
    assert session["managed_profile"] is True and session["profile_id"] == profile_id
    headers = {"Authorization": f"Bearer {session['access_token']}"}
    ready = (await client.get(WORKOUT, headers=headers)).json()
    started = await step(client, headers, ready, "start")
    assert started.status_code == 200
    recorded = await step(client, headers, started.json(), "record_set")
    assert recorded.status_code == 200 and recorded.json()["completed_sets"] == 1
    assert (await client.get(WORKOUT, headers=headers)).json() == recorded.json()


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
