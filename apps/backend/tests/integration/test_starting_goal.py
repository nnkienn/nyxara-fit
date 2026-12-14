from datetime import datetime
from uuid import UUID

import pytest
from sqlalchemy import select, update
from test_meals import MANUAL, prepare_health, sign_in

from app.infrastructure.adapters.health.models import health_profiles


# nnkienn: chọn ghi bữa, xác nhận lần đầu và đổi mục tiêu mà vẫn giữ mốc đo
@pytest.mark.anyio
async def test_first_goal_and_meal_confirmation(auth_case):
    client, mail, db = auth_case
    profile_id, headers = await sign_in(client, mail)
    _, other = await sign_in(client, mail)
    _, unverified = await sign_in(client, mail, verify=False)
    base = f"/profiles/{profile_id}"
    goal_url = f"{base}/starting-goal"
    health_url = f"{base}/health"
    assert (await client.put(goal_url, headers=headers, json={"goal": "meal"})).status_code == 409

    await prepare_health(client, profile_id, headers)
    status = (await client.get(health_url, headers=headers)).json()
    assert status["choose_starting_goal"] and status["starting_goal"] is None
    assert (await client.put(goal_url, headers=other, json={"goal": "meal"})).status_code == 404
    invalid = await client.put(goal_url, headers=headers, json={"goal": "invalid"})
    assert invalid.status_code == 422
    unverified_id = (await client.get("/profiles/me", headers=unverified)).json()["id"]
    rejected = await client.put(
        f"/profiles/{unverified_id}/starting-goal", headers=unverified, json={"goal": "meal"},
    )
    assert rejected.status_code == 403

    chosen = await client.put(goal_url, headers=headers, json={"goal": "meal"})
    assert chosen.status_code == 200
    assert chosen.json() == {"goal": "meal", "destination": "meal_entry"}
    columns = health_profiles.c
    scoped = columns.profile_id == UUID(profile_id)
    original = (await db.execute(
        select(columns.revision, columns.first_meal_started_at).where(scoped),
    )).one()
    status = (await client.get(health_url, headers=headers)).json()
    assert not status["choose_starting_goal"] and status["starting_goal"] == "meal"
    assert status["plan_status"] == "needs_screening"
    assert (await client.post(f"/plans/{profile_id}", headers=headers)).status_code == 409

    draft = await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})
    assert draft.status_code == 201
    confirmed = await client.put(f"/meals/{draft.json()['id']}/confirmation", headers=headers)
    assert confirmed.status_code == 200
    confirmed_at = datetime.fromisoformat(confirmed.json()["confirmed_at"])
    elapsed = confirmed_at - original.first_meal_started_at
    assert elapsed.total_seconds() >= 0

    repeated = await client.put(goal_url, headers=headers, json={"goal": "meal"})
    assert repeated.json() == chosen.json()
    changed = await client.put(goal_url, headers=headers, json={"goal": "training"})
    assert changed.json() == {"goal": "training", "destination": "training_setup"}
    assert (await db.execute(
        select(columns.revision, columns.first_meal_started_at).where(scoped),
    )).one() == original
    assert (await client.get(health_url, headers=headers)).json()["starting_goal"] == "training"


# nnkienn: hồ sơ cũ có thể chọn trong Cài đặt, nhánh tập vẫn yêu cầu sàng lọc
@pytest.mark.anyio
@pytest.mark.parametrize("legacy", [False, True])
async def test_profile_can_start_training(auth_case, legacy):
    client, mail, db = auth_case
    profile_id, headers = await sign_in(client, mail)
    await prepare_health(client, profile_id, headers)
    scoped = health_profiles.c.profile_id == UUID(profile_id)
    if legacy:
        await db.execute(update(health_profiles).where(scoped).values(starting_goal=None))
    base = f"/profiles/{profile_id}"
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert status["choose_starting_goal"] == (not legacy)
    assert status["starting_goal"] is None
    for goal, destination in [("training", "training_setup"), ("meal", "meal_entry")]:
        chosen = await client.put(f"{base}/starting-goal", headers=headers, json={"goal": goal})
        assert chosen.status_code == 200
        assert chosen.json() == {"goal": goal, "destination": destination}
    assert await db.scalar(select(health_profiles.c.first_meal_started_at).where(scoped)) is None
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert status["plan_status"] == "needs_screening"
