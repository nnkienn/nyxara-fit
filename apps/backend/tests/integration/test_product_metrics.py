from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import insert, select, update
from test_meals import MANUAL, prepare_health, sign_in

from app.application.tracking import logs
from app.application.training import training_plan
from app.infrastructure.adapters.auth.models import auth_events, auth_sessions, profiles, users
from app.infrastructure.adapters.health.models import (
    health_profiles,
    plan_sessions,
    plans,
    screenings,
    workout_logs,
)
from app.infrastructure.adapters.tracking.models import active_days


# nnkienn: kiểm quyền trên phiên thật, đo theo người và ngày thay vì số lượt
@pytest.mark.anyio
async def test_product_metrics(auth_case):
    client, mail, db = auth_case
    profile, owner = await sign_in(client, mail)
    other_id, other = await sign_in(client, mail)
    admin_id, admin = await sign_in(client, mail)
    url = "/admin/metrics"
    assert (await client.get(url, headers=admin)).status_code == 403
    admin_user = await db.scalar(select(profiles.c.user_id).where(profiles.c.id == UUID(admin_id)))
    await db.execute(update(users).where(users.c.id == admin_user).values(role="admin"))
    assert (await client.get(url, headers=admin)).status_code == 403
    await db.execute(update(auth_sessions).where(auth_sessions.c.user_id == admin_user)
                     .values(mfa_verified=True))
    empty = (await client.get(url, headers=admin)).json()
    assert empty["wau"] == 0 and empty["card_shared_pct"] is None
    now = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh"))
    start = now - timedelta(days=30)
    await db.execute(update(auth_events).where(
        auth_events.c.kind == "registered", auth_events.c.user_id != admin_user,
    ).values(created_at=start))
    await prepare_health(client, profile, owner)
    await prepare_health(client, other_id, other)
    for pid, offset in ((profile, 1), (profile, 7), (other_id, 7), (other_id, 24)):
        await db.execute(insert(active_days).values(
            profile_id=UUID(pid), day=start.date() + timedelta(days=offset),
        ))
    await client.get("/workouts/today", headers=owner)
    events = f"/profiles/{profile}/events"
    shared = {"kind": "card_shared"}
    assert (await client.post(events, headers=other, json=shared)).status_code == 404
    for invalid in ({"kind": "unknown"}, {**shared, "name": "Nam"}):
        assert (await client.post(events, headers=owner, json=invalid)).status_code == 422
    for _ in range(2):
        assert (await client.post(events, headers=owner, json=shared)).status_code == 204
    assert (await client.post(f"/profiles/{other_id}/events", headers=other, json={
        "kind": "invite_sent",
    })).status_code == 204
    for headers in (owner, other):
        draft = await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})
        meal = draft.json()
        if headers == owner:
            await client.put(f"/meals/{meal['id']}/confirmation", headers=headers)
        await client.post("/activity-logs", headers=headers, json={"kind": "walking",
                          "minutes": 10, "intensity": "light"})
    response = await client.get(url, headers=admin)
    assert response.headers["cache-control"] == "no-store"
    metrics = response.json()
    assert metrics["dau"] == 1 and metrics["wau"] == 2
    assert metrics["meal_and_movement_pct"] == metrics["card_shared_pct"] == 50
    assert metrics["cohorts"][0]["d1_pct"] is None
    assert metrics["cohorts"][1] == {
        "day": start.date().isoformat(), "registrations": 2,
        "d1_pct": 50, "d7_pct": 100, "d30_pct": 50,
    }
    assert metrics["weekly"][1] == {
        "week_start": (start.date() - timedelta(days=start.weekday())).isoformat(),
        "registrations": 2,
    }

    # Hồ sơ thứ hai chỉ có bữa nháp. Thử lại với bữa đã lưu và chỉ tập theo lịch.
    await client.put(f"/meals/{meal['id']}/confirmation", headers=other)
    assert (await client.get(url, headers=admin)).json()["meal_and_movement_pct"] == 100
    entries = (await client.get("/activity-logs", headers=other)).json()
    await client.delete(f"/activity-logs/{entries[0]['id']}", headers=other)
    screening_id, plan_id = uuid4(), uuid4()
    await db.execute(insert(screenings).values(
        id=screening_id, profile_id=UUID(other_id), answers={}, result="ok",
        advice="", created_at=now,
    ))
    await db.execute(insert(plans).values(
        id=plan_id, profile_id=UUID(other_id), profile_revision=uuid4(),
        screening_id=screening_id, week_start=now.date() - timedelta(days=now.weekday()),
    ))
    await db.execute(insert(plan_sessions).values(id=uuid4(), plan_id=plan_id, day=now.date()))
    log = {"finished_at": now.isoformat(), "items": []}
    await db.execute(insert(workout_logs).values(
        plan_id=plan_id, day=now.date(), updated_at=now, details=log,
    ))
    assert (await client.get(url, headers=admin)).json()["meal_and_movement_pct"] == 50
    await db.execute(update(workout_logs).where(workout_logs.c.plan_id == plan_id)
                     .values(details={**log, "previous_sets": 1}))
    assert (await client.get(url, headers=admin)).json()["meal_and_movement_pct"] == 100


# nnkienn: cùng thời điểm đã sang ngày mới ở Việt Nam nhưng vẫn là hôm trước ở Mỹ
@pytest.mark.anyio
async def test_event_local_day(auth_case, monkeypatch):
    client, mail, db = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    key = health_profiles.c.profile_id == UUID(profile)
    details = await db.scalar(select(health_profiles.c.details).where(key))
    await db.execute(update(health_profiles).where(key).values(
        details={**details, "timezone": "America/Los_Angeles"},
    ))

    # nnkienn: cố định giờ của hai use case, không ảnh hưởng phiên đăng nhập
    class Clock(datetime):
        # nnkienn: giữ cùng một thời điểm khi đổi múi giờ
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 12, 20, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(logs, "datetime", Clock)
    monkeypatch.setattr(training_plan, "datetime", Clock)
    base = f"/profiles/{profile}"
    await client.get("/workouts/today", headers=headers)
    await client.post(base + "/events", headers=headers, json={"kind": "card_shared"})
    data = (await client.get(base + "/data", headers=headers)).json()
    assert data["active_days"][0]["day"] == data["product_events"][0]["day"] == "2026-12-12"
