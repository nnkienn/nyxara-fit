from uuid import uuid4

import pytest
from test_auth import PASSWORD, bearer, fake_email, login, sign_up, verify
from test_meals import MANUAL, prepare_health, sign_in


# nnkienn: tải dữ liệu và rút đồng ý không xoá tài khoản hay dữ liệu người khác
@pytest.mark.anyio
async def test_export_and_withdraw(auth_case):
    client, mail, _ = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mail.code())).status_code == 204
    session = (await login(client, email)).json()
    profile = session["profile_id"]
    owner = bearer(session)
    await prepare_health(client, profile, owner)
    other_id, other = await sign_in(client, mail)
    await prepare_health(client, other_id, other)
    base = f"/profiles/{profile}"
    meal = (await client.post("/meals/drafts", headers=owner, json={"items": [MANUAL]})).json()
    url = f"/meals/{meal['id']}"
    assert (await client.put(url + "/confirmation", headers=owner)).status_code == 200
    assert (await client.put(url + "/favorite", headers=owner)).status_code == 204
    assert (await client.put(f"/water-logs/{uuid4()}", headers=owner, json={
        "day": meal["day"], "amount_ml": 250,
    })).status_code == 201
    assert (await client.put(f"/weight-logs/{meal['day']}", headers=owner, json={
        "weight_kg": 71,
    })).status_code == 201
    assert (await client.post("/activity-logs", headers=owner, json={
        "kind": "pickleball", "minutes": 15,
    })).status_code == 201
    for _ in range(2):
        assert (await client.get("/workouts/today", headers=owner)).status_code == 200
    assert (await client.post(base + "/events", headers=owner, json={
        "kind": "card_shared",
    })).status_code == 204
    redis = client._transport.app.state.photo_cache.redis
    keys = [f"fit:photo:{profile}:weight-v1:test", f"fit:meal-photo-first:{profile}:{uuid4()}"]
    other_key = f"fit:photo:{other_id}:weight-v1:test"
    await redis.set(other_key, "test", ex=60)
    for key in keys:
        await redis.set(key, "test", ex=60)
    withdraw = base + "/withdraw-consent"
    denied = await client.post(withdraw, headers=owner, json={"password": "wrong"})
    assert denied.status_code == 400 and await redis.exists(*keys) == 2
    file = await client.get(base + "/data", headers=owner)
    assert file.headers["cache-control"] == "no-store"
    assert file.headers["content-disposition"].startswith("attachment;")
    data = file.json()
    consent, = data["health_consents"]
    assert consent["version"] and consent["accepted_at"] and data["health_profiles"]
    assert data["meal_logs"][0]["id"] == data["meal_favorites"][0]["meal_id"] == meal["id"]
    assert data["water_logs"] and data["weigh_ins"] and data["activity_logs"]
    assert data["active_days"] == [{"profile_id": profile, "day": meal["day"]}]
    event, = data["product_events"]
    assert event["kind"] == "card_shared" and event["day"] == meal["day"]
    assert set(event) == {"id", "profile_id", "kind", "day", "created_at"}
    result = await client.post(withdraw, headers=owner, json={"password": PASSWORD})
    assert result.status_code == 204
    assert not await redis.exists(*keys)
    assert await redis.exists(other_key)
    untouched = await client.get(f"/profiles/{other_id}/health", headers=other)
    assert untouched.json()["stage"] == "ready"
    again = await login(client, email)
    assert again.status_code == 200 and again.json()["profile_id"] == profile
    owner = bearer(again.json())
    assert (await client.get(base + "/health", headers=owner)).json()["stage"] == "consent"
    await client.get("/workouts/today", headers=owner)
    assert (await client.post(base + "/events", headers=owner, json={
        "kind": "invite_sent",
    })).status_code == 409
    empty = (await client.get(base + "/data", headers=owner)).json()
    assert empty.pop("profile") == data["profile"] and not any(empty.values())
    assert (await client.put(
        base + "/health-consent", headers=owner, json={"version": consent["version"]},
    )).status_code == 204
    assert (await client.get(base + "/health", headers=owner)).json()["stage"] == "profile"
