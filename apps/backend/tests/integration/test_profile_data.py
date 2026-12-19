import json
from io import BytesIO
from uuid import UUID, uuid4

import pytest
from PIL import Image
from sqlalchemy import select
from test_auth import PASSWORD, bearer, fake_email, login, sign_up, verify
from test_food_tracking import photo_decision, photo_observation
from test_meals import prepare_health, sign_in

from app.infrastructure.adapters.health.models import consent_events
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.infrastructure.adapters.llm.models import ai_calls, ai_photo_corrections, ai_questions


# nnkienn: tải dữ liệu và rút đồng ý không xoá tài khoản hay dữ liệu người khác
@pytest.mark.anyio
async def test_export_and_withdraw(auth_case):
    client, mail, db = auth_case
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
    photo = BytesIO()
    Image.new("RGB", (16, 16)).save(photo, format="PNG")
    client._transport.app.state.food_tracking_vision = FakeLLM(
        photo_observation("Món mẫu", "Trứng chiên"),
        json.dumps({"items": [photo_decision("other"), photo_decision("trung-chien", factor=1)]}),
    )
    review = (await client.post(
        "/meals/log/photo", headers={**owner, "Content-Type": "image/png"},
        content=photo.getvalue(),
    )).json()
    item = review["suggestions"][1]["photo"]
    selection = {**item["selection"], "source": "dish", "portion_factor": 1.25, "quantity": 2}
    payload = {"items": [selection], "photo_review_id": review["photo_review_id"],
               "share_corrections": True, "photo_item_ids": [item["item_id"]]}
    assert (await client.post("/meals/drafts", headers=other, json=payload)).status_code == 422
    meal = (await client.post("/meals/drafts", headers=owner, json=payload)).json()
    assert meal["photo_first_changed"] is None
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
    question = "Bạn xem lịch giúp mình nhé"
    reply = await client.post("/coach/messages", headers=owner, json={"message": question})
    call_id = reply.json()["call_id"]
    feedback = f"/coach/messages/{call_id}/feedback"
    vote = {"feedback": "down", "share_question": True, "question": question}
    assert (await client.post(feedback, headers=other, json=vote)).status_code == 404
    assert (await client.post(feedback, headers=owner, json=vote)).status_code == 204
    redis = client._transport.app.state.photo_cache.redis
    keys = [f"fit:photo:{profile}:weight-v1:test", f"fit:meal-photo-review:{profile}:{uuid4()}"]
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
    assert any(row["id"] == call_id and row["feedback"] == "down" for row in data["ai_calls"])
    edit, = data["ai_photo_corrections"]
    assert edit["item_id"] == item["item_id"] and edit["predicted_dish"] == "trung-chien"
    assert edit["selected_factor"] == 1.25 and edit["selected_quantity"] == 2
    assert data["ai_questions"][0]["question"] == question
    consent, = data["health_consents"]
    assert consent["version"] and consent["accepted_at"] and data["health_profiles"]
    account, = data["account"]
    assert account["email"] == email and "password_hash" not in account
    assert data["auth_sessions"] and "device_digest" not in data["auth_sessions"][0]
    assert data["meal_logs"][0]["id"] == data["meal_favorites"][0]["meal_id"] == meal["id"]
    assert data["water_logs"] and data["weigh_ins"] and data["activity_logs"]
    assert data["active_days"] == [{"profile_id": profile, "day": meal["day"]}]
    event, = data["product_events"]
    assert event["kind"] == "card_shared" and event["day"] == meal["day"]
    assert set(event) == {"id", "profile_id", "kind", "day", "created_at"}
    result = await client.post(withdraw, headers=owner, json={"password": PASSWORD})
    assert result.status_code == 204
    assert await db.scalar(select(ai_calls.c.id).where(
        ai_calls.c.profile_id == UUID(profile),
    )) is None
    assert await db.scalar(select(ai_questions.c.call_id).where(
        ai_questions.c.call_id == UUID(call_id),
    )) is None
    assert await db.scalar(select(ai_photo_corrections.c.item_id).where(
        ai_photo_corrections.c.meal_id == UUID(meal["id"]),
    )) is None
    assert not await redis.exists(*keys)
    assert not await redis.keys(f"fit:coach-session:{profile}:*")
    assert (await client.post(feedback, headers=owner, json=vote)).status_code == 404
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
    assert empty.pop("profile") == data["profile"]
    kept = {"account", "auth_sessions", "auth_events", "consent_events"}
    assert not any(rows for name, rows in empty.items() if name not in kept)
    history = sorted(empty["consent_events"], key=lambda row: row["occurred_at"])
    assert [(row["kind"], row["action"]) for row in history] == [
        ("health", "granted"), ("health", "withdrawn"),
    ]
    assert (await client.put(
        base + "/health-consent", headers=owner, json={"version": consent["version"]},
    )).status_code == 204
    assert (await client.get(base + "/health", headers=owner)).json()["stage"] == "profile"


# nnkienn: xoá tài khoản vẫn giữ bằng chứng cấp và rút đồng ý theo mã hồ sơ
@pytest.mark.anyio
async def test_delete_account_keeps_consent_evidence(auth_case):
    client, mail, db = auth_case
    profile, owner = await sign_in(client, mail)
    await prepare_health(client, profile, owner)
    removed = await client.post(
        "/auth/delete-account", headers=owner, json={"password": "MealTest-9876321!"},
    )
    assert removed.status_code == 204
    rows = (await db.execute(
        select(consent_events.c.kind, consent_events.c.action)
        .where(consent_events.c.profile_id == UUID(profile))
        .order_by(consent_events.c.occurred_at),
    )).all()
    assert [tuple(row) for row in rows] == [("health", "granted"), ("health", "withdrawn")]
