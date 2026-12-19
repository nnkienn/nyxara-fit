from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pyotp
import pytest
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.auth.models import users
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog

PASSWORD = "Privacy-admin-test-2026-nyxara"
MOBILE = {"X-Client": "mobile"}


# nnkienn: đăng ký và đăng nhập một tài khoản thử nghiệm qua kênh mobile
async def _create_account(client, mailbox, email: str) -> tuple[str, dict[str, str]]:
    body = {"email": email, "password": PASSWORD}
    reg = await client.post("/auth/register", headers=MOBILE, json=body)
    assert reg.status_code == 202
    ver = await client.post(
        "/auth/verify-email",
        headers=MOBILE,
        json={"registration_id": reg.json()["registration_id"], "code": mailbox.code()},
    )
    assert ver.status_code == 204
    login = await client.post("/auth/login", headers=MOBILE, json=body)
    assert login.status_code == 200
    data = login.json()
    headers = {**MOBILE, "Authorization": "Bearer " + data["access_token"]}
    return data["profile_id"], headers


# nnkienn: gán vai trò và tùy chọn bật xác thực hai bước cho tài khoản thử nghiệm
async def _grant_role(
    client, connection, email: str, headers: dict[str, str], role: str, mfa: bool,
):
    await connection.execute(update(users).where(users.c.email == email).values(role=role))
    if not mfa:
        return None
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    enable = await client.post(
        "/auth/2fa/enable",
        headers=headers,
        json={"code": pyotp.TOTP(secret).now()},
    )
    assert enable.status_code == 200
    return secret


# nnkienn: kiểm tra ma trận phân quyền tách biệt giữa user, content_admin, privacy_admin và admin
@pytest.mark.anyio
async def test_admin_role_matrix_and_2fa(auth_case):
    client, mailbox, connection = auth_case

    # 1. User thường bị chặn mọi màn quản trị
    user_email = f"user-{uuid4().hex}@example.org"
    _, user_h = await _create_account(client, mailbox, user_email)
    assert (await client.get("/auth/session", headers=user_h)).json() == {
        "destination": "/app",
        "admin_sections": [],
    }
    assert (await client.get("/admin/videos", headers=user_h)).status_code == 403
    assert (await client.get("/admin/privacy/requests", headers=user_h)).status_code == 403
    assert (await client.get("/admin/privacy/audit-events", headers=user_h)).status_code == 403

    # 2. content_admin chưa 2FA bị ép về /account/security và bị chặn mọi API quản trị
    content_email = f"content-{uuid4().hex}@example.org"
    _, content_h = await _create_account(client, mailbox, content_email)
    await _grant_role(client, connection, content_email, content_h, "content_admin", mfa=False)
    assert (await client.get("/auth/session", headers=content_h)).json() == {
        "destination": "/account/security",
        "admin_sections": [],
    }
    assert (await client.get("/admin/videos", headers=content_h)).status_code == 403
    assert (await client.get("/admin/privacy/requests", headers=content_h)).status_code == 403

    # Sau khi bật 2FA: vào được content nhưng vẫn bị chặn privacy
    await _grant_role(client, connection, content_email, content_h, "content_admin", mfa=True)
    assert (await client.get("/auth/session", headers=content_h)).json() == {
        "destination": "/admin",
        "admin_sections": ["content"],
    }
    assert (await client.get("/admin/videos", headers=content_h)).status_code == 200
    assert (await client.get("/admin/metrics", headers=content_h)).status_code == 200
    assert (await client.get("/admin/dish-candidates", headers=content_h)).status_code == 200
    assert (await client.get("/admin/privacy/requests", headers=content_h)).status_code == 403
    assert (
        await client.post(
            "/admin/privacy/consents/lookup",
            headers=content_h,
            json={"email": user_email},
        )
    ).status_code == 403
    assert (await client.get("/admin/privacy/audit-events", headers=content_h)).status_code == 403

    # 3. privacy_admin chưa 2FA bị chặn
    privacy_email = f"privacy-{uuid4().hex}@example.org"
    _, privacy_h = await _create_account(client, mailbox, privacy_email)
    await _grant_role(client, connection, privacy_email, privacy_h, "privacy_admin", mfa=False)
    assert (await client.get("/auth/session", headers=privacy_h)).json() == {
        "destination": "/account/security",
        "admin_sections": [],
    }
    assert (await client.get("/admin/privacy/requests", headers=privacy_h)).status_code == 403

    # Sau khi bật 2FA: destination là /admin/privacy, vào được privacy nhưng bị chặn content
    privacy_secret = await _grant_role(
        client, connection, privacy_email, privacy_h, "privacy_admin", mfa=True
    )
    assert (await client.get("/auth/session", headers=privacy_h)).json() == {
        "destination": "/admin/privacy",
        "admin_sections": ["privacy"],
    }
    assert (await client.get("/admin/privacy/requests", headers=privacy_h)).status_code == 200
    assert (await client.get("/admin/privacy/audit-events", headers=privacy_h)).status_code == 200
    assert (await client.get("/admin/videos", headers=privacy_h)).status_code == 403
    assert (await client.get("/admin/dish-candidates", headers=privacy_h)).status_code == 403
    assert (await client.get("/admin/metrics", headers=privacy_h)).status_code == 403
    assert (await client.get("/admin/ai-usage", headers=privacy_h)).status_code == 403
    # privacy_admin không được tắt 2FA
    disable = await client.post(
        "/auth/2fa/disable",
        headers=privacy_h,
        json={"password": PASSWORD, "code": pyotp.TOTP(privacy_secret).now()},
    )
    assert disable.status_code == 403

    # 4. admin toàn quyền có cả hai khu vực
    owner_email = f"owner-{uuid4().hex}@example.org"
    _, owner_h = await _create_account(client, mailbox, owner_email)
    await _grant_role(client, connection, owner_email, owner_h, "admin", mfa=True)
    assert (await client.get("/auth/session", headers=owner_h)).json() == {
        "destination": "/admin",
        "admin_sections": ["content", "privacy"],
    }
    assert (await client.get("/admin/videos", headers=owner_h)).status_code == 200
    assert (await client.get("/admin/privacy/requests", headers=owner_h)).status_code == 200


# nnkienn: kiểm tra hàng chờ, tra đồng ý không lộ dữ liệu sức khoẻ và nhật ký admin
@pytest.mark.anyio
async def test_privacy_queue_consent_lookup_and_audit_log(auth_case):
    client, mailbox, connection = auth_case

    # Tạo content_admin và privacy_admin đã xác thực 2FA
    content_email = f"cadmin-{uuid4().hex}@example.org"
    _, content_h = await _create_account(client, mailbox, content_email)
    await _grant_role(client, connection, content_email, content_h, "content_admin", mfa=True)

    privacy_email = f"padmin-{uuid4().hex}@example.org"
    _, privacy_h = await _create_account(client, mailbox, privacy_email)
    await _grant_role(client, connection, privacy_email, privacy_h, "privacy_admin", mfa=True)

    # Tạo một người dùng đồng ý dữ liệu sức khoẻ và lưu hồ sơ sức khoẻ
    member_email = f"member-{uuid4().hex}@example.org"
    member_profile_id, member_h = await _create_account(client, mailbox, member_email)
    consent_res = await client.put(
        f"/profiles/{member_profile_id}/health-consent",
        headers=member_h,
        json={"version": HEALTH_CONSENT_VERSION},
    )
    assert consent_res.status_code == 204
    profile_res = await client.put(
        f"/profiles/{member_profile_id}/health",
        headers=member_h,
        json={
            "sex": "male",
            "birth_date": "1995-05-10",
            "height_cm": 172,
            "weight_kg": 70.5,
            "activity_level": "light",
            "goal": "stay_healthy",
            "setting": "home",
            "equipment": [],
            "painful_joints": [],
            "level": 1,
            "sessions_per_week": 3,
        },
    )
    assert profile_res.status_code == 204

    # 1. content_admin duyệt video -> phải ghi nhật ký admin_audit_events trong cùng transaction
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")[:1]
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed_catalog(db, entries)
    exercise_id = entries[0].exercise.id
    review = await client.put(
        f"/admin/videos/{exercise_id}",
        headers=content_h,
        json={"video_url": "https://example.org/v/1", "approved": True},
    )
    assert review.status_code == 200

    # 2. privacy_admin tạo 2 yêu cầu (1 quá hạn, 1 mới nhận) và kiểm tra tính hạn + sắp xếp
    old_received = (datetime.now(UTC) - timedelta(days=5)).isoformat()
    req_old = await client.post(
        "/admin/privacy/requests",
        headers=privacy_h,
        json={
            "channel": "email",
            "kind": "deletion",
            "profile_id": member_profile_id,
            "identity_verified": False,
            "received_at": old_received,
        },
    )
    assert req_old.status_code == 201
    old_data = req_old.json()
    assert old_data["overdue"] is True
    assert old_data["status"] == "open"
    assert (
        datetime.fromisoformat(old_data["complete_by"])
        - datetime.fromisoformat(old_data["received_at"])
        == timedelta(days=20)
    )

    req_new = await client.post(
        "/admin/privacy/requests",
        headers=privacy_h,
        json={"channel": "in_app", "kind": "access", "identity_verified": True},
    )
    assert req_new.status_code == 201
    new_data = req_new.json()
    assert new_data["overdue"] is False
    assert new_data["due_soon"] is False

    # Danh sách sắp theo hạn gần nhất (req_old trước req_new)
    queue = (await client.get("/admin/privacy/requests", headers=privacy_h)).json()
    assert [item["id"] for item in queue[:2]] == [old_data["id"], new_data["id"]]

    # Cập nhật req_old sang done -> đóng yêu cầu, tắt cờ overdue
    updated = await client.patch(
        f"/admin/privacy/requests/{old_data['id']}",
        headers=privacy_h,
        json={"status": "done", "identity_verified": True},
    )
    assert updated.status_code == 200
    upd_data = updated.json()
    assert upd_data["status"] == "done"
    assert upd_data["identity_verified"] is True
    assert upd_data["closed_at"] is not None
    assert upd_data["overdue"] is False

    done_only = (await client.get("/admin/privacy/requests?status=done", headers=privacy_h)).json()
    assert [item["id"] for item in done_only] == [old_data["id"]]

    # 3. Tra bằng chứng đồng ý theo email -> không lộ dữ liệu sức khoẻ
    lookup_active = await client.post(
        "/admin/privacy/consents/lookup",
        headers=privacy_h,
        json={"email": member_email},
    )
    assert lookup_active.status_code == 200
    evidence = lookup_active.json()
    assert evidence["profile_id"] == member_profile_id
    assert evidence["account_status"] == "active"
    assert len(evidence["events"]) >= 1
    assert evidence["events"][0]["kind"] == "health"
    assert evidence["events"][0]["action"] == "granted"
    # Đảm bảo tuyệt đối không có dữ liệu sức khoẻ hay email trong payload
    raw_text = lookup_active.text
    for forbidden_key in ("weight_kg", "height_cm", "70.5", "birth_date", "1995", member_email):
        assert forbidden_key not in raw_text

    # 4. Xoá tài khoản người dùng -> tra bằng email không thấy nhưng vẫn trả bằng profile_id
    del_res = await client.post(
        "/auth/delete-account",
        headers=member_h,
        json={"password": PASSWORD},
    )
    assert del_res.status_code == 204

    lookup_missing = await client.post(
        "/admin/privacy/consents/lookup",
        headers=privacy_h,
        json={"email": member_email},
    )
    assert lookup_missing.status_code == 200
    assert lookup_missing.json() == {
        "profile_id": None,
        "account_status": "not_found",
        "events": [],
    }

    lookup_fallback = await client.post(
        "/admin/privacy/consents/lookup",
        headers=privacy_h,
        json={"email": member_email, "profile_id": member_profile_id},
    )
    assert lookup_fallback.status_code == 200
    fb_data = lookup_fallback.json()
    assert fb_data["profile_id"] == member_profile_id
    assert fb_data["account_status"] == "deleted"
    actions = {ev["action"] for ev in fb_data["events"]}
    assert {"granted", "withdrawn"}.issubset(actions)

    # 5. Xoá tài khoản content_admin để chắc nhật ký admin không mất theo khoá ngoại
    await connection.execute(delete(users).where(users.c.email == content_email))

    # 6. Kiểm tra nhật ký thao tác admin đủ sự kiện, phân trang mới nhất trước, không lưu email
    audit_res = await client.get(
        "/admin/privacy/audit-events?limit=20&offset=0", headers=privacy_h
    )
    assert audit_res.status_code == 200
    audit_page = audit_res.json()
    assert audit_page["total"] >= 6
    recorded_actions = [item["action"] for item in audit_page["items"]]
    assert "review_video" in recorded_actions
    assert "create_privacy_request" in recorded_actions
    assert "update_privacy_request" in recorded_actions
    assert recorded_actions.count("lookup_consent_evidence") >= 3
    # Không lưu email người dùng trong nhật ký admin
    assert member_email not in audit_res.text
    # Kiểm tra target của review_video
    video_events = [item for item in audit_page["items"] if item["action"] == "review_video"]
    assert video_events[0]["target_kind"] == "exercise_video"
    assert video_events[0]["target_id"] == exercise_id
    assert video_events[0]["actor_role"] == "content_admin"
    assert UUID(video_events[0]["actor_user_id"])
