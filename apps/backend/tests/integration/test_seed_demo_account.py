# nnkienn: kiểm tài khoản demo đăng nhập và giữ nguyên dữ liệu khi seed lại
from datetime import datetime, timedelta
from secrets import token_urlsafe
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.presentation.cli.seed_demo_account import seed_demo_account


# nnkienn: seed hai lượt trên Postgres và đọc lại tài khoản qua API thật
@pytest.mark.anyio
async def test_seed_demo_account_is_idempotent_and_can_login(auth_case):
    client, mailbox, connection = auth_case
    async with (
        AsyncSession(connection, join_transaction_mode="create_savepoint") as db,
        db.begin(),
    ):
        await seed_catalog(db, load_catalog(FIXTURE_DIRECTORY / "exercises.json"))

    email = f"demo-{uuid4().hex}@example.org"
    password = token_urlsafe(24)
    state = client._transport.app.state
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db:
        assert await seed_demo_account(state, db, email, password) is True
        assert await seed_demo_account(state, db, email, password) is False
    assert not mailbox.messages

    login = await client.post("/auth/login", headers={"X-Client": "mobile"}, json={
        "email": email, "password": password,
    })
    assert login.status_code == 200
    session = login.json()
    assert "challenge" not in session and not session.get("mfa_enrollment_required")
    headers = {"Authorization": f"Bearer {session['access_token']}"}
    profile_id = session["profile_id"]
    assert (await client.get("/profiles/me", headers=headers)).json()["ui_mode"] == "standard"
    health = (await client.get(f"/profiles/{profile_id}/health", headers=headers)).json()
    assert health["stage"] == "ready" and health["screening"]["result"] == "ok"
    profile = health["health"]
    assert (profile["sex"], profile["height_cm"], profile["weight_kg"]) == ("male", 170, 78)
    assert profile["setting"] == "gym" and profile["painful_joints"] == ["knee"]
    today = datetime.now(ZoneInfo(profile["timezone"])).date()
    plan = (await client.get(f"/plans/{profile_id}", headers=headers)).json()
    # Lộ trình tạo giữa tuần chỉ xếp buổi vào những ngày còn lại của tuần.
    assert len(plan["sessions"]) == min(3, 7 - today.weekday())
    assert any(item["exercise_id"] for session in plan["sessions"] for item in session["items"])

    for days_ago in range(3):
        day = today - timedelta(days=days_ago)
        history = (await client.get("/meals", headers=headers, params={"day": str(day)})).json()
        assert history["total"] == 1 and history["meals"][0]["confirmed_at"] is not None
    readings = (await client.get("/weight-logs", headers=headers)).json()
    assert [entry["day"] for entry in readings] == [
        str(today - timedelta(days=days_ago)) for days_ago in range(14)
    ]
