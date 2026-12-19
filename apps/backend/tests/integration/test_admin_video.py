from uuid import uuid4

import pyotp
import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.auth.models import users
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog

PASSWORD = "Video-test-only-2026-nyxara"
MOBILE = {"X-Client": "mobile"}


# nnkienn: kiểm tra quyền, yêu cầu 2FA và hiển thị video qua endpoint người dùng
@pytest.mark.anyio
async def test_admin_video_review(auth_case):
    client, mailbox, connection = auth_case
    email = f"video-{uuid4().hex}@example.org"
    body = {"email": email, "password": PASSWORD}
    registration = await client.post("/auth/register", headers=MOBILE, json=body)
    assert registration.status_code == 202
    verified = await client.post("/auth/verify-email", headers=MOBILE, json={
        "registration_id": registration.json()["registration_id"],
        "code": mailbox.code(),
    })
    assert verified.status_code == 204
    login = await client.post("/auth/login", headers=MOBILE, json=body)
    assert login.status_code == 200
    headers = {**MOBILE, "Authorization": "Bearer " + login.json()["access_token"]}
    assert (await client.get("/auth/session", headers=headers)).json() == {
        "destination": "/app", "admin_sections": []
    }
    assert (await client.get("/admin/videos", headers=headers)).status_code == 403
    assert (await client.get("/admin/ai-metrics", headers=headers)).status_code == 403

    await connection.execute(update(users).where(users.c.email == email).values(role="admin"))
    assert (await client.get("/auth/session", headers=headers)).json() == {
        "destination": "/account/security", "admin_sections": []
    }
    assert (await client.get("/admin/videos", headers=headers)).status_code == 403
    assert (await client.get("/admin/ai-metrics", headers=headers)).status_code == 403
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    enabled = await client.post("/auth/2fa/enable", headers=headers, json={
        "code": pyotp.TOTP(setup.json()["secret"]).now()
    })
    assert enabled.status_code == 200
    assert (await client.get("/auth/session", headers=headers)).json() == {
        "destination": "/admin", "admin_sections": ["content", "privacy"]
    }
    metrics = await client.get("/admin/ai-metrics", headers=headers)
    assert metrics.status_code == 200
    assert "# TYPE fit_ai_requests_total counter" in metrics.text

    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")[:1]
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed_catalog(db, entries)
    exercise = entries[0].exercise.id
    video = f"/admin/videos/{exercise}"
    guide = f"/exercises/{exercise}"
    url = "https://example.org/videos/warm-up"
    assert (await client.get("/admin/videos", headers=headers)).status_code == 200
    invalid = await client.put(video, headers=headers, json={
        "video_url": "http://example.org/video", "approved": True
    })
    assert invalid.status_code == 400
    pending = await client.put(video, headers=headers, json={"video_url": url, "approved": False})
    assert pending.status_code == 200 and not pending.json()["approved"]
    assert (await client.get(guide, headers=headers)).json()["video_url"] is None
    approved = await client.put(video, headers=headers, json={"video_url": url, "approved": True})
    assert approved.status_code == 200 and approved.json()["approved"]
    assert (await client.get(guide, headers=headers)).json()["video_url"] == url

    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed_catalog(db, entries)
    assert (await client.get(guide, headers=headers)).json()["video_url"] == url

    unpublished = await client.put(
        video, headers=headers, json={"video_url": url, "approved": False}
    )
    assert unpublished.status_code == 200
    assert (await client.get(guide, headers=headers)).json()["video_url"] is None
