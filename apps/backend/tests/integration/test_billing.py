from datetime import UTC, datetime, timedelta
from ipaddress import IPv6Address
from unittest.mock import AsyncMock
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, update
from test_auth import MOBILE, PASSWORD, bearer, fake_email, login, verify
from test_meals import MANUAL, prepare_health, sign_in
from test_oauth import oauth_flow

from app.domain.auth.oauth import ExternalIdentity
from app.infrastructure.adapters.auth.models import users
from app.infrastructure.adapters.auth.oauth import OAuthProviders
from app.infrastructure.adapters.health.models import health_profiles


# nnkienn: đọc gói qua phiên thật, không lưu cache
async def plan(client, headers):
    result = await client.get("/billing/plan", headers=headers)
    assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
    return result.json()


# nnkienn: kiểm chuyển gói, hết hạn, trần ngày địa phương, chống spam và ưu tiên khẩn cấp
@pytest.mark.anyio
async def test_trial_and_quotas(auth_case):
    client, mail, db = auth_case
    assert (await client.get("/billing/plan")).status_code == 401
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    zone = "Pacific/Kiritimati"
    row = await db.scalar(select(health_profiles.c.details))
    await db.execute(update(health_profiles).values(details={**row, "timezone": zone}))
    free = await plan(client, headers)
    assert free["plan"] == "free" and free["trial_available"] and not free["pro_until"]
    assert free["invite_url"] == "http://localhost:3000/?invite=" + free["invite_code"]
    assert {k: v["remaining"] for k, v in free["quota"].items()} == {
        "photos": 3, "coach": 10, "estimates": 2,
    }
    redis = client._transport.app.state.auth_limiter.redis
    day = datetime.now(ZoneInfo(zone)).date()
    key = f"fit:coach-messages:{profile}"
    await redis.set(f"{key}:{day}", 10, ex=60)
    coach = "/coach/messages"
    limited = await client.post(coach, headers=headers, json={"message": "Chào bạn"})
    assert limited.status_code == 429 and limited.json()["code"] == "ai_quota_exceeded"
    urgent = await client.post(coach, headers=headers, json={"message": "Đau ngực"})
    assert urgent.json()["status"] == "urgent" and "115" in urgent.json()["message"]
    for status in (200, 200, 429):
        response = await client.post("/meals/estimate", headers=headers, json={"name": "Món mẫu"})
        assert response.status_code == status
    assert response.json()["code"] == "ai_quota_exceeded"
    export = (await client.get(f"/profiles/{profile}/data", headers=headers)).json()
    assert {r["flow"] for r in export["ai_calls"] if r["outcome"] == "quota"} == {
        "coach", "estimate",
    }
    assert (await client.post("/meals/log", headers=headers,
                              json={"text": "1 chén cơm"})).status_code == 200
    saved = await client.post("/meals/log/selection", headers=headers, json={"items": [MANUAL]})
    assert saved.json()["status"] == "saved"
    now = datetime.now(UTC)
    trial = (await client.post("/billing/trial", headers=headers)).json()
    assert trial["plan"] == "pro" and not trial["trial_available"]
    assert now + timedelta(days=7) <= datetime.fromisoformat(trial["pro_until"]) <= (
        datetime.now(UTC) + timedelta(days=7)
    )
    assert trial["quota"]["coach"] == {
        "limit": 100, "used": 10, "remaining": 90, "remaining_ratio": 0.9,
    }
    assert trial["quota"]["estimates"] == {
        "limit": 20, "used": 2, "remaining": 18, "remaining_ratio": 0.9,
    }
    assert trial["invite_code"] == free["invite_code"]
    assert (await client.post("/billing/trial", headers=headers)).status_code == 409
    for _ in range(6):
        assert (await client.post(coach, headers=headers, json={"message": "Xin chào"})).is_success
    spam = await client.post(coach, headers=headers, json={"message": "Xin chào"})
    assert spam.status_code == 429 and "code" not in spam.json()
    await db.execute(update(users).values(pro_until=now))
    expired = await plan(client, headers)
    assert expired["plan"] == "free" and not expired["trial_available"]
    assert expired["quota"]["coach"] == {
        "limit": 10, "used": 16, "remaining": 0, "remaining_ratio": 0.0,
    }
    assert (await client.post("/billing/trial", headers=headers)).status_code == 409


# nnkienn: thưởng email đã xác minh đúng một lượt, không đổi người mời khi gửi lại mã
@pytest.mark.anyio
async def test_referral_rewards(auth_case):
    client, mail, _ = auth_case
    _, owner = await sign_in(client, mail)
    base = (await client.post("/billing/trial", headers=owner)).json()
    for number in range(1, 8):
        email = fake_email()
        code = base["invite_code"] if number <= 6 else "sai"
        body = {"email": email, "password": PASSWORD, "invite_code": code}
        result = await client.post("/auth/register", headers=MOBILE, json=body)
        assert result.status_code == 202
        if number == 1:
            assert (await plan(client, owner))["rewarded_invites"] == 0
            result = await client.post("/auth/register", headers=MOBILE,
                                       json={**body, "invite_code": "sai"})
        registration = result.json()["registration_id"]
        otp = mail.code()
        assert (await verify(client, registration, otp)).status_code == 204
        assert (await verify(client, registration, otp)).status_code == 400
        guest = bearer((await login(client, email)).json())
        data = await plan(client, guest)
        assert data["plan"] == ("pro" if number <= 6 else "free")
        if number == 1:
            assert (await client.post("/billing/trial", headers=guest)).status_code == 409
            again = await client.post("/auth/register", headers=MOBILE,
                                      json={**body, "invite_code": data["invite_code"]})
            assert again.status_code == 202
            assert (await plan(client, guest))["rewarded_invites"] == 0
        current = await plan(client, owner)
        assert current["rewarded_invites"] == min(5, number)
        assert datetime.fromisoformat(current["pro_until"]) == (
            datetime.fromisoformat(base["pro_until"]) + timedelta(days=7 * min(5, number))
        )


# nnkienn: OAuth đã xác minh thưởng ngay khi tạo, đăng nhập lại không tính thêm
@pytest.mark.anyio
async def test_oauth_referral(auth_case, monkeypatch):
    client, mail, _ = auth_case
    _, owner = await sign_in(client, mail)
    # nnkienn: cô lập cửa sổ chống spam OAuth giữa các lần chạy trên cùng Redis
    client._transport.client = (str(IPv6Address(uuid4().int)), 1234)
    code = (await plan(client, owner))["invite_code"]
    identity = ExternalIdentity("google", str(uuid4()), "fake-google-client", fake_email())
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: identity.client_id)
    monkeypatch.setattr(OAuthProviders, "_exchange", AsyncMock(return_value=identity))
    for _ in range(2):
        proof = await oauth_flow(client, "google", "start")
        result = await client.post("/auth/oauth/complete", headers=MOBILE,
                                   json={**proof, "invite_code": code})
        assert (await plan(client, bearer(result.json())))["plan"] == "pro"
        assert (await plan(client, owner))["rewarded_invites"] == 1


# nnkienn: hồ sơ QR dùng gói chủ hộ, không thể kích hoạt dùng thử thay chủ hộ
@pytest.mark.anyio
async def test_managed_plan(auth_case):
    client, mail, _ = auth_case
    _, owner = await sign_in(client, mail)
    root = "/auth/managed-profiles"
    created = await client.post(root, headers=owner, json={"display_name": "Bác Hoa"})
    profile = UUID(created.json()["id"])
    invite = (await client.post(f"{root}/{profile}/invite", headers=owner)).json()
    result = await client.post("/auth/managed-login", headers=MOBILE, json={"code": invite["code"]})
    member = bearer(result.json())
    assert not (await plan(client, member))["trial_available"]
    assert (await client.post("/billing/trial", headers=member)).status_code == 403
    trial = (await client.post("/billing/trial", headers=owner)).json()
    managed = await plan(client, member)
    assert managed["pro_until"] == trial["pro_until"] and managed["quota"]["photos"]["limit"] == 30
