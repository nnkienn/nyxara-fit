import re
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import insert, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.auth import token_digest
from app.infrastructure.auth_models import (
    challenges,
    household_members,
    households,
    profiles,
    users,
)
from app.presentation.api.auth_dependencies import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE
from app.presentation.api.main import create_app, lifespan

PASSWORD = "Buoi-tap-gia-cua-Nam-2030"
NEW_PASSWORD = "Nam-da-chon-khoa-moi-2030"
MOBILE = {"X-Client": "mobile"}


# nnkienn: hộp thư giả nhận mã cho các luồng xác thực HTTP
class TestMailbox:
    __test__ = False

    def __init__(self):
        self.messages = []

    # nnkienn: ghi thư giả để test đọc bằng chứng đã gửi
    async def send(self, to, subject, body):
        self.messages.append((to, subject, body))

    # nnkienn: lấy mã sáu số từ thư xác minh
    def code(self):
        return re.search(r"\b\d{6}\b", self.messages[-1][2]).group()

    # nnkienn: lấy token trong fragment của link đặt lại
    def reset_token(self):
        return re.search(r"#token=([A-Za-z0-9_-]+)", self.messages[-1][2]).group(1)


# nnkienn: dùng Postgres thật và rollback mọi thay đổi của từng ca
@pytest.fixture
async def auth_case():
    app = create_app()
    async with lifespan(app):
        engine = app.state.session_factory.kw["bind"]
        async with engine.connect() as connection:
            transaction = await connection.begin()
            app.state.session_factory = async_sessionmaker(
                connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
            )
            mailbox = TestMailbox()
            app.state.email_sender = mailbox
            try:
                async with AsyncClient(
                    transport=ASGITransport(app=app), base_url="https://testserver"
                ) as client:
                    yield client, mailbox, connection
            finally:
                await transaction.rollback()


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

    assert (await client.post(location, json=payload, headers=headers)).status_code == 401
    payload["old_password"] = PASSWORD
    assert (await client.post(location, json=payload, headers=headers)).status_code == 204
    assert len(mailbox.messages) == 2
    assert mailbox.messages[-1][0] == email
    assert "đã đổi" in mailbox.messages[-1][1]
    assert (await refresh(client, current)).status_code == 200
    assert (await refresh(client, other)).status_code == 401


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
