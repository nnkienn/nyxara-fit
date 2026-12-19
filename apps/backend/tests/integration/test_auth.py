from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pyotp
import pytest
from sqlalchemy import insert, select, update

from app.application.auth.accounts import token_digest
from app.infrastructure.adapters.auth.models import (
    auth_sessions,
    challenges,
    household_members,
    households,
    managed_invites,
    profiles,
    recovery_codes,
    refresh_tokens,
    totp_factors,
    users,
)
from app.infrastructure.adapters.health.models import health_consents, health_profiles, screenings
from app.presentation.api.auth_dependencies import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE

PASSWORD = "Buoi-tap-gia-cua-Nam-2030"
NEW_PASSWORD = "Nam-da-chon-khoa-moi-2030"
MOBILE = {"X-Client": "mobile", "X-Fit-Device": "95354ddd-e4a0-4b32-aaa0-5781a7501381"}


# nnkienn: tạo địa chỉ giả riêng để Redis không nhầm lượt của các ca
def fake_email():
    return f"nam-{uuid4().hex}@example.org"


# nnkienn: đăng ký qua hợp đồng công khai của ứng dụng
async def sign_up(client, email, *, password=PASSWORD, headers=MOBILE):
    response = await client.post(
        "/auth/register", json={"email": email, "password": password}, headers=headers
    )
    assert response.status_code == 202, response.text
    return response.json()["registration_id"]


# nnkienn: nhập mã khớp với lần đăng ký đã nhận
async def verify(client, registration_id, code):
    return await client.post(
        "/auth/verify-email",
        headers=MOBILE,
        json={"registration_id": registration_id, "code": code},
    )


# nnkienn: gọi luồng đăng nhập native qua HTTP
async def login(client, email, password=PASSWORD):
    return await client.post(
        "/auth/login", json={"email": email, "password": password}, headers=MOBILE
    )


# nnkienn: gửi phiên native theo chuẩn Bearer
def bearer(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


# nnkienn: kiểm tra đường dùng refresh bao gồm các mã đã xoay hoặc hết hiệu lực
async def refresh(client, session):
    return await client.post(
        "/auth/refresh", json={"refresh_token": session["refresh_token"]}, headers=MOBILE
    )


# nnkienn: đổi email qua mã một lần, cảnh báo máy mới và giới hạn nhật ký cho chính chủ
@pytest.mark.anyio
async def test_email_change_audit_and_new_device(auth_case):
    client, mailbox, _ = auth_case
    email, replacement = fake_email(), fake_email()
    registered = await sign_up(client, email)
    assert (await verify(client, registered, mailbox.code())).status_code == 204
    current = (await login(client, email)).json()
    new_device = await client.post(
        "/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={**MOBILE, "X-Fit-Device": str(uuid4())},
    )
    assert new_device.status_code == 200
    assert mailbox.messages[-1][0:2] == (email, "Đăng nhập mới vào Nyxara Fit")
    assert (await login(client, email, NEW_PASSWORD)).status_code == 401
    headers = bearer(current)
    response = await client.post(
        "/auth/change-email",
        headers=headers,
        json={
            "email": replacement,
            "password": PASSWORD,
        },
    )
    assert response.status_code == 202
    assert mailbox.messages[-1][0] == replacement
    payload = {"registration_id": response.json()["registration_id"], "code": mailbox.code()}
    url = "/auth/change-email/verify"
    assert (await client.post(url, headers=headers, json=payload)).status_code == 204
    assert (await client.post(url, headers=headers, json=payload)).status_code == 400
    assert mailbox.messages[-1][0:2] == (email, "Email Nyxara Fit đã đổi")
    assert (await refresh(client, new_device.json())).status_code == 401
    assert (await login(client, email)).status_code == 401
    assert (await login(client, replacement)).status_code == 200
    events = (await client.get("/auth/events", headers=headers)).json()
    assert {"registered", "login_succeeded", "login_failed", "email_changed"} <= {
        event["kind"] for event in events
    }
    assert all(event["ip_prefix"] == "127.0.0.0/24" for event in events)


# nnkienn: QR và mã tay dùng chung một lượt ghép, hết hạn và thu hồi theo đúng hộ
@pytest.mark.anyio
async def test_managed_login_scope_expiry_and_revocation(auth_case):
    client, mailbox, connection = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    manager = bearer((await login(client, email)).json())
    root = "/auth/managed-profiles"
    created = await client.post(root, headers=manager, json={"display_name": "Bác Hoa"})
    assert created.status_code == 201
    profile = created.json()["id"]
    invite_url = f"{root}/{profile}/invite"
    result = await client.post(invite_url, headers=manager)
    assert result.status_code == 200
    invite = result.json()
    signin = "/auth/managed-login"
    child = await client.post(signin, headers=MOBILE, json={"code": invite["qr_token"]})
    assert child.status_code == 200 and child.json()["profile_id"] == profile
    assert child.json()["managed_profile"] is True
    assert (
        await client.post(signin, headers=MOBILE, json={"code": invite["code"]})
    ).status_code == 401
    sessions_url = f"{root}/{profile}/sessions"
    assert (await client.delete(sessions_url, headers=manager)).status_code == 204
    assert (await refresh(client, child.json())).status_code == 401
    expired = (await client.post(invite_url, headers=manager)).json()
    await connection.execute(update(managed_invites).values(expires_at=datetime.now(UTC)))
    assert (
        await client.post(signin, headers=MOBILE, json={"code": expired["qr_token"]})
    ).status_code == 401
    removed = await client.post(
        f"{root}/{profile}/delete",
        headers=manager,
        json={
            "password": PASSWORD,
        },
    )
    assert removed.status_code == 204
    assert (await client.get(root, headers=manager)).json() == []


# nnkienn: quản lý phiên chính chủ, tương thích phiên cũ và chặn cả access lẫn refresh đã thu hồi
@pytest.mark.anyio
async def test_manage_sessions(auth_case):
    client, _, connection = auth_case
    email, another_email = fake_email(), fake_email()
    await sign_up(client, email)
    await sign_up(client, another_email)
    current = (await login(client, email)).json()
    other = (await login(client, email)).json()
    another = (await login(client, another_email)).json()

    response = await client.get("/auth/sessions", headers=bearer(current))
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    sessions = response.json()
    assert len(sessions) == 2 and sum(session["current"] for session in sessions) == 1
    other_id = next(session["id"] for session in sessions if not session["current"])
    assert all(session["device_name"] == "Ứng dụng" for session in sessions)

    await connection.execute(
        update(auth_sessions)
        .where(auth_sessions.c.id == UUID(other_id))
        .values(device_name=None, created_at=None, last_seen_at=None)
    )
    sessions = (await client.get("/auth/sessions", headers=bearer(current))).json()
    assert next(session for session in sessions if session["id"] == other_id)["created_at"] is None

    foreign = (await client.get("/auth/sessions", headers=bearer(another))).json()[0]["id"]
    denied = await client.delete(f"/auth/sessions/{foreign}", headers=bearer(current))
    assert denied.status_code == 404
    removed = await client.delete(f"/auth/sessions/{other_id}", headers=bearer(current))
    assert removed.status_code == 204
    assert (await client.get("/profiles/me", headers=bearer(other))).status_code == 401
    assert (await refresh(client, other)).status_code == 401
    assert (await client.delete("/auth/sessions", headers=bearer(current))).status_code == 204
    assert (await client.get("/profiles/me", headers=bearer(current))).status_code == 401
    assert (await client.get("/profiles/me", headers=bearer(another))).status_code == 200


# nnkienn: xóa chính chủ sau xác thực lại, đẩy hết phiên và cascade dữ liệu sức khỏe
@pytest.mark.anyio
async def test_delete_account_and_dependent_data(auth_case):
    client, _, connection = auth_case
    email, other_email = fake_email(), fake_email()
    await sign_up(client, email)
    await sign_up(client, other_email)
    current = (await login(client, email)).json()
    other_session = (await login(client, email)).json()
    other_account = (await login(client, other_email)).json()
    profile_id = UUID(current["profile_id"])
    user_id = await connection.scalar(select(users.c.id).where(users.c.email == email))
    other_id = await connection.scalar(select(users.c.id).where(users.c.email == other_email))
    managed_ids = [uuid4(), uuid4()]
    family_id, other_family_id = uuid4(), uuid4()
    await connection.execute(
        insert(users),
        [{"id": managed_id, "role": "user", "email_verified": False} for managed_id in managed_ids],
    )
    await connection.execute(
        insert(profiles),
        [{"id": uuid4(), "user_id": managed_id, "ui_mode": "simple"} for managed_id in managed_ids],
    )
    await connection.execute(
        insert(households),
        [
            {"id": family_id, "manager_user_id": user_id},
            {"id": other_family_id, "manager_user_id": other_id},
        ],
    )
    await connection.execute(
        insert(household_members),
        [
            {"household_id": family_id, "user_id": managed_ids[0]},
            {"household_id": family_id, "user_id": managed_ids[1]},
            {"household_id": other_family_id, "user_id": managed_ids[1]},
        ],
    )
    now = datetime.now(UTC)
    await connection.execute(
        insert(health_consents).values(
            profile_id=profile_id,
            version="test",
            accepted_at=now,
        )
    )
    await connection.execute(
        insert(health_profiles).values(
            profile_id=profile_id,
            details={
                "sex": "male", "birth_date": "1998-01-10", "height_cm": 170, "weight_kg": 78,
                "activity_level": "light", "goal": "maintain", "setting": "home",
                "equipment": [], "painful_joints": [], "level": 1, "sessions_per_week": 3,
                "preferred_time": None,
            },
            revision=uuid4(),
        )
    )
    await connection.execute(
        insert(screenings).values(
            id=uuid4(),
            profile_id=profile_id,
            answers={},
            result="ok",
            advice="",
            created_at=now,
        )
    )

    wrong = await client.post(
        "/auth/delete-account",
        json={"password": NEW_PASSWORD},
        headers=bearer(current),
    )
    assert wrong.status_code == 400
    assert (await client.get("/profiles/me", headers=bearer(current))).status_code == 200
    removed = await client.post(
        "/auth/delete-account",
        json={"password": PASSWORD},
        headers=bearer(current),
    )
    assert removed.status_code == 204
    assert removed.headers["Cache-Control"] == "no-store"
    for session in (current, other_session):
        assert (await client.get("/profiles/me", headers=bearer(session))).status_code == 401
        assert (await refresh(client, session)).status_code == 401
        assert not await connection.scalar(
            select(refresh_tokens.c.digest).where(
                refresh_tokens.c.digest == token_digest(session["refresh_token"]),
            )
        )
    assert (await client.get("/profiles/me", headers=bearer(other_account))).status_code == 200
    assert not await connection.scalar(select(users.c.id).where(users.c.id == user_id))
    assert not await connection.scalar(select(users.c.id).where(users.c.id == managed_ids[0]))
    assert await connection.scalar(select(users.c.id).where(users.c.id == managed_ids[1]))
    assert not await connection.scalar(select(profiles.c.id).where(profiles.c.id == profile_id))
    for table in (health_consents, health_profiles, screenings):
        assert not await connection.scalar(
            select(table.c.profile_id).where(
                table.c.profile_id == profile_id,
            )
        )


# nnkienn: kiểm tra quản trị viên, khóa TOTP mã hóa, chống dùng lại mã và xóa có 2FA
@pytest.mark.anyio
async def test_totp_and_recovery_codes(auth_case):
    client, mailbox, connection = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    await connection.execute(update(users).where(users.c.email == email).values(role="admin"))
    bootstrap = (await login(client, email)).json()
    headers = bearer(bootstrap)
    assert bootstrap["mfa_enrollment_required"] is True
    assert (await client.get("/profiles/me", headers=headers)).status_code == 403
    assert (await client.get("/auth/2fa", headers=headers)).json() == {
        "enabled": False,
        "available": True,
        "required": True,
    }
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    assert setup.headers["Cache-Control"] == "no-store"
    secret = setup.json()["secret"]
    encrypted = await connection.scalar(select(totp_factors.c.encrypted_secret))
    assert encrypted and secret not in encrypted
    code = pyotp.TOTP(secret).now()
    enabled = await client.post("/auth/2fa/enable", headers=headers, json={"code": code})
    assert enabled.status_code == 200
    backup = enabled.json()["recovery_codes"]
    assert len(set(backup)) == 10
    assert (await client.get("/profiles/me", headers=headers)).status_code == 200

    challenge = (await login(client, email)).json()
    assert set(challenge) == {"mfa_challenge"}
    verify_url = "/auth/login/mfa"
    request = {"challenge": challenge["mfa_challenge"], "code": code}
    assert (await client.post(verify_url, headers=MOBILE, json=request)).status_code == 401
    request["code"] = backup[0]
    confirmed = await client.post(verify_url, headers=MOBILE, json=request)
    assert confirmed.status_code == 200
    assert (await client.post(verify_url, headers=MOBILE, json=request)).status_code == 401
    request["challenge"] = (await login(client, email)).json()["mfa_challenge"]
    assert (await client.post(verify_url, headers=MOBILE, json=request)).status_code == 401
    assert (
        await client.post(
            "/auth/delete-account",
            headers=headers,
            json={
                "password": PASSWORD,
            },
        )
    ).status_code == 400
    next_code = pyotp.TOTP(secret).at(datetime.now(UTC) + timedelta(seconds=30))
    assert (
        await client.post(
            "/auth/delete-account",
            headers=headers,
            json={
                "password": PASSWORD,
                "code": next_code,
            },
        )
    ).status_code == 204
    assert not await connection.scalar(select(totp_factors.c.user_id))
    assert not await connection.scalar(select(recovery_codes.c.digest))
    assert (await refresh(client, confirmed.json())).status_code == 401


# nnkienn: sáu lần 2FA hợp lệ không tiêu hết hạn mức dành cho lần sai
@pytest.mark.anyio
async def test_mfa_success_releases_login_attempt(auth_case):
    client, mailbox, _ = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    session = (await login(client, email)).json()
    headers = bearer(session)
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    enabled = await client.post("/auth/2fa/enable", headers=headers, json={
        "code": pyotp.TOTP(setup.json()["secret"]).now(),
    })
    assert enabled.status_code == 200
    for code in enabled.json()["recovery_codes"][:6]:
        challenge = (await login(client, email)).json()["mfa_challenge"]
        response = await client.post("/auth/login/mfa", headers=MOBILE, json={
            "challenge": challenge, "code": code,
        })
        assert response.status_code == 200, response.text


# nnkienn: tắt 2FA bằng TOTP mới gỡ khóa và toàn bộ mã dự phòng
@pytest.mark.anyio
async def test_disable_totp_requires_password_and_new_code(auth_case):
    client, mailbox, connection = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    headers = bearer((await login(client, email)).json())
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    totp = pyotp.TOTP(setup.json()["secret"])
    code = totp.now()
    response = await client.post("/auth/2fa/enable", headers=headers, json={"code": code})
    assert response.status_code == 200
    repeated = await client.post(
        "/auth/2fa/disable", headers=headers, json={"password": PASSWORD, "code": code}
    )
    assert repeated.status_code == 400
    next_code = totp.at(datetime.now(UTC) + timedelta(seconds=30))
    disabled = await client.post(
        "/auth/2fa/disable", headers=headers, json={"password": PASSWORD, "code": next_code}
    )
    assert disabled.status_code == 204
    assert not await connection.scalar(select(totp_factors.c.user_id))
    assert not await connection.scalar(select(recovery_codes.c.digest))
    assert "access_token" in (await login(client, email)).json()


# nnkienn: tài khoản chưa xác minh vẫn đăng nhập, tính năng gia đình chờ xác minh
@pytest.mark.anyio
async def test_verify_email_unlocks_family(auth_case):
    client, mailbox, _ = auth_case
    email = fake_email()
    registration_id = await sign_up(client, email)
    session = (await login(client, email)).json()
    route = f"/profiles/{session['profile_id']}/family-access"

    assert (await client.get(route, headers=bearer(session))).status_code == 403
    assert (await verify(client, registration_id, mailbox.code())).status_code == 204
    assert (await client.get(route, headers=bearer(session))).status_code == 204
    assert (await verify(client, registration_id, mailbox.code())).status_code == 400

    await sign_up(client, email)
    assert len(mailbox.messages) == 1


# nnkienn: không phân biệt sai mật khẩu với địa chỉ chưa từng đăng ký
@pytest.mark.anyio
async def test_login_does_not_reveal_account(auth_case):
    client, mailbox, db = auth_case
    email = fake_email()
    weak = await client.post(
        "/auth/register", headers=MOBILE, json={"email": email, "password": "password123"}
    )
    assert weak.status_code == 400
    assert "phổ biến" in weak.json()["detail"]
    assert len(mailbox.messages) == 0

    await sign_up(client, email)
    password_hash = await db.scalar(select(users.c.password_hash).where(users.c.email == email))
    assert password_hash.startswith("$argon2id$")
    invalid_password = await login(client, email, "Sai-mat-khau-gia")
    unknown_email = await login(client, fake_email(), "Sai-mat-khau-gia")
    assert invalid_password.status_code == unknown_email.status_code == 401
    assert invalid_password.json() == unknown_email.json()


# nnkienn: lần thứ sáu bị giới hạn kể cả với mật khẩu đúng
@pytest.mark.anyio
async def test_login_rate_limit(auth_case):
    client, _, _ = auth_case
    email = fake_email()
    await sign_up(client, email)
    for _ in range(5):
        assert (await login(client, email, "Sai-mat-khau-gia")).status_code == 401
    blocked = await login(client, email)
    assert blocked.status_code == 429
    assert 0 < int(blocked.headers["Retry-After"]) <= 900


# nnkienn: mã đã quá năm lượt nhập sai hoặc hết hạn không mở được tính năng
@pytest.mark.anyio
async def test_verification_attempts_and_expiry(auth_case):
    client, mailbox, db = auth_case
    email = fake_email()
    registration_id = await sign_up(client, email)
    correct = mailbox.code()
    wrong = "000000" if correct != "000000" else "000001"
    for _ in range(5):
        assert (await verify(client, registration_id, wrong)).status_code == 400
    assert (await verify(client, registration_id, correct)).status_code == 400

    expired_id = await sign_up(client, email)
    await db.execute(
        update(challenges)
        .where(challenges.c.id == UUID(expired_id))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    assert (await verify(client, expired_id, mailbox.code())).status_code == 400


# nnkienn: xác minh lượt đăng ký mới vô hiệu phiên dùng mật khẩu chưa xác minh trước đó
@pytest.mark.anyio
async def test_re_registration_verifies_its_own_password(auth_case):
    client, mailbox, _ = auth_case
    email = fake_email()
    previous_id = await sign_up(client, email)
    previous_code = mailbox.code()
    stale = (await login(client, email)).json()

    new_id = await sign_up(client, email, password=NEW_PASSWORD)
    assert (await verify(client, new_id, mailbox.code())).status_code == 204
    assert (await verify(client, previous_id, previous_code)).status_code == 400
    assert (await refresh(client, stale)).status_code == 401
    assert (await login(client, email)).status_code == 401
    assert (await login(client, email, NEW_PASSWORD)).status_code == 200


# nnkienn: token cũ thu hồi đúng chuỗi đang bị dùng lại và giữ phiên trên thiết bị khác
@pytest.mark.anyio
async def test_refresh_rotation_replay_and_logout(auth_case):
    client, _, _ = auth_case
    email = fake_email()
    await sign_up(client, email)
    first = (await login(client, email)).json()
    other = (await login(client, email)).json()
    rotated = await refresh(client, first)
    assert rotated.status_code == 200
    second = rotated.json()
    assert first["refresh_token"] != second["refresh_token"]
    profile_url = f"/profiles/{second['profile_id']}"
    assert (await client.get(profile_url, headers=bearer(second))).status_code == 200

    assert (await refresh(client, first)).status_code == 401
    assert (await refresh(client, second)).status_code == 401
    assert (await client.get(profile_url, headers=bearer(second))).status_code == 401
    assert (await client.get(profile_url, headers=bearer(other))).status_code == 200

    assert (await client.post("/auth/logout", headers=bearer(other))).status_code == 204
    assert (await refresh(client, other)).status_code == 401
    assert (await client.get(profile_url, headers=bearer(other))).status_code == 401


# nnkienn: link đặt lại hết hạn, dùng một lần và đăng xuất mọi phiên cũ
@pytest.mark.anyio
async def test_reset_password_expiry_replay_and_revoke_all(auth_case):
    client, mailbox, db = auth_case
    email = fake_email()
    await sign_up(client, email)
    sessions = [(await login(client, email)).json() for _ in range(2)]
    unknown = await client.post(
        "/auth/forgot-password", json={"email": fake_email()}, headers=MOBILE
    )
    known = await client.post("/auth/forgot-password", json={"email": email}, headers=MOBILE)
    assert "/reset-password#token=" in mailbox.messages[-1][2]
    assert unknown.status_code == known.status_code == 202
    assert unknown.json() == known.json()
    assert len(mailbox.messages) == 2
    token = mailbox.reset_token()
    await db.execute(
        update(challenges)
        .where(challenges.c.digest == token_digest(token))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    payload = {"password": NEW_PASSWORD, "token": token}
    denied = await client.post("/auth/reset-password", json=payload, headers=MOBILE)
    assert denied.status_code == 400

    await client.post("/auth/forgot-password", json={"email": email}, headers=MOBILE)
    payload["token"] = mailbox.reset_token()
    assert (
        await client.post("/auth/reset-password", json=payload, headers=MOBILE)
    ).status_code == 204
    assert (
        await client.post("/auth/reset-password", json=payload, headers=MOBILE)
    ).status_code == 400
    for session in sessions:
        assert (await refresh(client, session)).status_code == 401
        assert (
            await client.get(f"/profiles/{session['profile_id']}", headers=bearer(session))
        ).status_code == 401
    assert (await login(client, email)).status_code == 401
    assert (await login(client, email, NEW_PASSWORD)).status_code == 200

    await client.post("/auth/forgot-password", json={"email": email}, headers=MOBILE)
    assert len(mailbox.messages) == 3


# nnkienn: đổi mật khẩu giữ phiên hiện tại và gửi thư báo
@pytest.mark.anyio
async def test_change_password(auth_case):
    client, mailbox, _ = auth_case
    email = fake_email()
    await sign_up(client, email)
    current = (await login(client, email)).json()
    other = (await login(client, email)).json()
    location = "/auth/change-password"
    headers = bearer(current)
    payload = {"old_password": "Sai-mat-khau-gia", "new_password": NEW_PASSWORD}

    rejected = await client.post(location, json=payload, headers=headers)
    assert rejected.status_code == 400
    assert rejected.json()["detail"] == "Mật khẩu hiện tại không đúng."
    payload["old_password"] = PASSWORD
    assert (await client.post(location, json=payload, headers=headers)).status_code == 204
    assert len(mailbox.messages) == 2
    assert mailbox.messages[-1][0] == email
    assert "đã đổi" in mailbox.messages[-1][1]
    assert (await refresh(client, current)).status_code == 200
    assert (await refresh(client, other)).status_code == 401


# nnkienn: chặn lượt dò thứ sáu mà vẫn giữ phiên hợp lệ của người dùng
@pytest.mark.anyio
async def test_change_password_limits_failed_attempts(auth_case):
    client, _, _ = auth_case
    email = fake_email()
    await sign_up(client, email)
    headers = bearer((await login(client, email)).json())
    payload = {"old_password": "Sai-mat-khau-gia", "new_password": NEW_PASSWORD}
    for _ in range(5):
        response = await client.post("/auth/change-password", json=payload, headers=headers)
        assert response.status_code == 400
    denied = await client.post("/auth/change-password", json=payload, headers=headers)
    assert denied.status_code == 429
    assert int(denied.headers["Retry-After"]) > 0
    assert (await client.get("/auth/session", headers=headers)).status_code == 200


# nnkienn: trả 404 khi đọc hoặc sửa hồ sơ ngoài quyền
@pytest.mark.anyio
async def test_cross_profile_access_is_hidden(auth_case):
    client, mailbox, db = auth_case
    email_a, email_b = fake_email(), fake_email()
    registration = await sign_up(client, email_a)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    session_a = (await login(client, email_a)).json()
    await sign_up(client, email_b)
    session_b = (await login(client, email_b)).json()
    route_b = f"/profiles/{session_b['profile_id']}"
    assert (await client.get(route_b, headers=bearer(session_a))).status_code == 404
    assert (
        await client.patch(route_b, headers=bearer(session_a), json={"ui_mode": "simple"})
    ).status_code == 404
    own = await client.get(route_b, headers=bearer(session_b))
    assert own.json()["ui_mode"] == "standard"

    manager_id = await db.scalar(select(users.c.id).where(users.c.email == email_a))
    household_id, managed_id, profile_id = uuid4(), uuid4(), uuid4()
    await db.execute(insert(users).values(id=managed_id, role="user", email_verified=False))
    await db.execute(insert(profiles).values(id=profile_id, user_id=managed_id, ui_mode="simple"))
    await db.execute(insert(households).values(id=household_id, manager_user_id=manager_id))
    await db.execute(
        insert(household_members).values(household_id=household_id, user_id=managed_id)
    )
    managed = await client.patch(
        f"/profiles/{profile_id}", headers=bearer(session_a), json={"ui_mode": "standard"}
    )
    assert managed.json()["ui_mode"] == "standard"
    assert (
        await client.get(f"/profiles/{profile_id}", headers=bearer(session_b))
    ).status_code == 404


# nnkienn: web cần CSRF trên mọi thao tác ghi, cookie không đổi được sang native
@pytest.mark.anyio
async def test_web_cookies_and_csrf(auth_case):
    client, _, _ = auth_case
    email = fake_email()
    credentials = {"email": email, "password": PASSWORD}
    assert (await client.post("/auth/register", json=credentials)).status_code == 403
    csrf_response = await client.get("/auth/csrf")
    csrf_headers = {"X-CSRF-Token": csrf_response.json()["csrf_token"]}
    assert client.cookies.get(CSRF_COOKIE)
    await sign_up(client, email, headers=csrf_headers)
    logged_in = await client.post("/auth/login", json=credentials, headers=csrf_headers)
    assert logged_in.status_code == 200
    assert set(logged_in.json()) == {"profile_id"}
    assert {ACCESS_COOKIE, REFRESH_COOKIE}.issubset(client.cookies.keys())
    for cookie in logged_in.headers.get_list("set-cookie"):
        assert all(item in cookie.lower() for item in ("secure", "httponly", "samesite=lax"))

    route = f"/profiles/{logged_in.json()['profile_id']}"
    assert (await client.get(route)).status_code == 200
    assert (await client.patch(route, json={"ui_mode": "simple"})).status_code == 403
    assert (await client.post("/auth/refresh", headers=MOBILE)).status_code == 403
    assert (await client.patch(route, json={"ui_mode": "simple"}, headers=csrf_headers)).json()[
        "ui_mode"
    ] == "simple"
    renewed = await client.post("/auth/refresh", headers=csrf_headers)
    assert renewed.status_code == 200
    assert set(renewed.json()) == {"profile_id"}
    assert (await client.post("/auth/logout", headers=csrf_headers)).status_code == 204
    assert client.cookies.get(ACCESS_COOKIE) is None
    assert client.cookies.get(REFRESH_COOKIE) is None
