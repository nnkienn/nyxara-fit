import base64
import hashlib
import hmac
import json
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import SecretStr
from sqlalchemy import select
from test_auth import MOBILE, bearer, fake_email, login, sign_up, verify

from app.domain.auth.oauth import AppleNotification, ExternalIdentity
from app.infrastructure.adapters.auth.models import auth_identities
from app.infrastructure.adapters.auth.oauth import OAuthProviders, _nonce_matches


# nnkienn: ký signed_request giống định dạng Meta dùng cho webhook xóa dữ liệu và gỡ quyền
def meta_signed_request(user_id: str, secret: str) -> str:
    payload = json.dumps({"algorithm": "HMAC-SHA256", "user_id": user_id}).encode()
    encoded_payload = base64.urlsafe_b64encode(payload).rstrip(b"=").decode("ascii")
    sig = hmac.new(secret.encode(), encoded_payload.encode("ascii"), hashlib.sha256).digest()
    encoded_sig = base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii")
    return f"{encoded_sig}.{encoded_payload}"


# nnkienn: thực hiện lượt OAuth giả qua callback thật để kiểm state và Redis một lần
async def oauth_flow(client, provider, action, *, headers=MOBILE, native=False, locale="vi"):
    await client._transport.app.state.coach_redis.flushdb()
    response = await client.post(
        f"/auth/oauth/{provider}/{action}",
        headers=headers,
        json={"native_apple": native, "locale": locale},
    )
    assert response.status_code == 200, response.text
    flow = response.json()
    proof = {"state": flow["state"], "verifier": flow["verifier"]}
    if native:
        assert flow["nonce"] and flow["authorization_url"] is None
        return {**proof, "apple_code": "signed-native-example", "apple_id_token": "signed-id-token"}
    if provider == "google":
        assert "code_challenge_method=S256" in flow["authorization_url"]
        callback = await client.get(
            "/auth/oauth/google/callback",
            params={"state": flow["state"], "code": "example"},
        )
    elif provider == "facebook":
        assert "code_challenge_method=S256" in flow["authorization_url"]
        assert "scope=public_profile%2Cemail" in flow["authorization_url"]
        callback = await client.get(
            "/auth/oauth/facebook/callback",
            params={"state": flow["state"], "code": "example"},
        )
    else:
        callback = await client.post(
            "/auth/oauth/apple/callback",
            data={"state": flow["state"], "code": "example"},
        )
    assert callback.status_code == 303
    return proof


# nnkienn: email trùng không tự gộp, còn liên kết rõ ràng dùng đúng phiên và đúng một lần
@pytest.mark.anyio
async def test_linked_google_identity_reuses_account(auth_case, monkeypatch):
    client, mailbox, _ = auth_case
    email = fake_email()
    identity = ExternalIdentity("google", str(uuid4()), "fake-google-client", email)
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: identity.client_id)
    monkeypatch.setattr(OAuthProviders, "_exchange", AsyncMock(return_value=identity))
    registered = await sign_up(client, email)
    assert (await verify(client, registered, mailbox.code())).status_code == 204
    original = (await login(client, email)).json()

    proof = await oauth_flow(client, "google", "start")
    invalid = await client.post(
        "/auth/oauth/complete",
        headers=MOBILE,
        json={**proof, "verifier": "x" * 43},
    )
    assert invalid.status_code == 400
    conflict = await client.post("/auth/oauth/complete", headers=MOBILE, json=proof)
    assert conflict.status_code == 400
    assert "liên kết" in conflict.json()["detail"]
    assert (
        await client.post("/auth/oauth/complete", headers=MOBILE, json=proof)
    ).status_code == 400

    headers = {**MOBILE, **bearer(original)}
    link = await oauth_flow(client, "google", "link", headers=headers)
    linked = await client.post("/auth/oauth/complete-link", headers=headers, json=link)
    assert linked.status_code == 204
    assert (await client.get("/auth/methods", headers=headers)).json()["providers"] == ["google"]
    followup = await oauth_flow(client, "google", "start")
    result = await client.post("/auth/oauth/complete", headers=MOBILE, json=followup)
    assert result.status_code == 200
    assert result.json()["profile_id"] == original["profile_id"]


# nnkienn: bảo vệ xóa tài khoản Apple-only, bắt buộc thu hồi trước khi bỏ mã mã hóa
@pytest.mark.anyio
async def test_delete_apple_identity_revokes_provider_first(auth_case, monkeypatch):
    client, _, connection = auth_case
    identity = ExternalIdentity("apple", str(uuid4()), "fake-apple-app", fake_email(), "sealed")
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: identity.client_id)
    monkeypatch.setattr(OAuthProviders, "_exchange", AsyncMock(return_value=identity))
    revoke = AsyncMock()
    monkeypatch.setattr(OAuthProviders, "revoke", revoke)
    proof = await oauth_flow(client, "apple", "start", native=True)
    response = await client.post("/auth/oauth/complete", headers=MOBILE, json=proof)
    assert response.status_code == 200
    headers = {**MOBILE, **bearer(response.json())}
    methods = (await client.get("/auth/methods", headers=headers)).json()
    assert methods == {"password": False, "managed": False, "providers": ["apple"]}

    withdraw = await oauth_flow(client, "apple", "withdraw", headers=headers)
    profile = response.json()["profile_id"]
    assert (await client.post(
        f"/profiles/{profile}/withdraw-consent", headers=headers, json=withdraw,
    )).status_code == 204
    revoke.assert_not_awaited()
    assert (await client.get("/auth/methods", headers=headers)).json() == methods

    # Apple web form_post dùng chung flow state và liên kết cùng subject.
    delete = await oauth_flow(client, "apple", "delete", headers=headers)
    removed = await client.post("/auth/oauth/complete-delete", headers=headers, json=delete)
    assert removed.status_code == 204
    revoke.assert_awaited_once()
    assert revoke.await_args.args[0].encrypted_refresh == "sealed"
    assert (await client.get("/profiles/me", headers=headers)).status_code == 401
    assert not await connection.scalar(select(auth_identities.c.subject))


# nnkienn: đăng nhập Facebook, chặn gỡ khi là phương thức duy nhất và xử lý webhook Meta
@pytest.mark.anyio
async def test_facebook_oauth_unlink_and_meta_webhooks(auth_case, monkeypatch):
    client, _, connection = auth_case
    secret = "meta-test-secret-for-signed-request"
    fb_subject = f"fb-{uuid4().hex}"
    fb_identity = ExternalIdentity("facebook", fb_subject, "fb-app-id", fake_email())
    google_identity = ExternalIdentity("google", str(uuid4()), "google-id", fake_email())
    exchange = AsyncMock(return_value=fb_identity)
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: "fake-client")
    monkeypatch.setattr(OAuthProviders, "_exchange", exchange)
    monkeypatch.setattr(
        client._transport.app.state.oauth.settings, "auth_facebook_app_id", "fb-app"
    )
    monkeypatch.setattr(
        client._transport.app.state.oauth.settings,
        "auth_facebook_app_secret",
        SecretStr(secret),
    )

    proof = await oauth_flow(client, "facebook", "start")
    login_resp = await client.post("/auth/oauth/complete", headers=MOBILE, json=proof)
    assert login_resp.status_code == 200
    headers = {**MOBILE, **bearer(login_resp.json())}

    # Không cho gỡ Facebook nếu là phương thức duy nhất.
    blocked = await client.delete("/auth/oauth/facebook", headers=headers)
    assert blocked.status_code == 400

    # Webhook gỡ quyền Meta phải thu hồi phiên hiện tại.
    deauth = await client.post(
        "/auth/oauth/facebook/deauthorize",
        data={"signed_request": meta_signed_request(fb_subject, secret)},
    )
    assert deauth.status_code == 200
    assert (await client.get("/profiles/me", headers=headers)).status_code == 401

    # Chữ ký giả bị từ chối.
    forged = await client.post(
        "/auth/oauth/facebook/data-deletion",
        data={"signed_request": meta_signed_request(fb_subject, "wrong-secret")},
    )
    assert forged.status_code == 400

    # Đăng nhập lại, liên kết thêm Google rồi gỡ Facebook thành công.
    relogin = await client.post(
        "/auth/oauth/complete", headers=MOBILE, json=await oauth_flow(client, "facebook", "start")
    )
    assert relogin.status_code == 200
    headers = {**MOBILE, **bearer(relogin.json())}
    exchange.return_value = google_identity
    link_proof = await oauth_flow(client, "google", "link", headers=headers)
    assert (
        await client.post("/auth/oauth/complete-link", headers=headers, json=link_proof)
    ).status_code == 204
    assert (await client.delete("/auth/oauth/facebook", headers=headers)).status_code == 204
    assert (await client.get("/auth/methods", headers=headers)).json()["providers"] == ["google"]

    # Liên kết lại Facebook rồi gửi webhook xóa dữ liệu cho tài khoản Facebook-only.
    fb_only_subject = f"fb-only-{uuid4().hex}"
    exchange.return_value = ExternalIdentity("facebook", fb_only_subject, "fb-app", fake_email())
    fb_only_login = await client.post(
        "/auth/oauth/complete", headers=MOBILE, json=await oauth_flow(client, "facebook", "start")
    )
    assert fb_only_login.status_code == 200
    fb_only_headers = {**MOBILE, **bearer(fb_only_login.json())}
    deletion = await client.post(
        "/auth/oauth/facebook/data-deletion",
        data={"signed_request": meta_signed_request(fb_only_subject, secret)},
    )
    assert deletion.status_code == 200
    payload = deletion.json()
    assert f"/deletion-status?code={payload['confirmation_code']}" in payload["url"]
    assert (await client.get("/profiles/me", headers=fb_only_headers)).status_code == 401

    status_resp = await client.get(f"/auth/oauth/deletion-status/{payload['confirmation_code']}")
    assert status_resp.status_code == 200
    assert status_resp.json()["status"] == "completed"
    assert status_resp.json()["provider"] == "facebook"

    # Subject không tồn tại vẫn trả mã tra cứu công khai mà không lộ trạng thái tài khoản.
    missing_deletion = await client.post(
        "/auth/oauth/facebook/data-deletion",
        data={"signed_request": meta_signed_request("unknown-fb-user", secret)},
    )
    assert missing_deletion.status_code == 200
    missing_code = missing_deletion.json()["confirmation_code"]
    missing_status = await client.get(f"/auth/oauth/deletion-status/{missing_code}")
    assert missing_status.status_code == 200
    assert missing_status.json()["status"] == "not_found"
    assert not await connection.scalar(
        select(auth_identities.c.subject).where(auth_identities.c.subject == fb_only_subject)
    )


# nnkienn: thông báo consent-revoked từ Apple xóa refresh, thu hồi phiên và không chặn xóa tài khoản
@pytest.mark.anyio
async def test_apple_server_notification_and_nonblocking_delete(auth_case, monkeypatch):
    client, _, connection = auth_case
    subject = str(uuid4())
    identity = ExternalIdentity("apple", subject, "fake-apple-app", fake_email(), "sealed-old")
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: identity.client_id)
    exchange = AsyncMock(return_value=identity)
    monkeypatch.setattr(OAuthProviders, "_exchange", exchange)
    monkeypatch.setattr(
        OAuthProviders,
        "parse_apple_notification",
        AsyncMock(return_value=AppleNotification("consent-revoked", subject, "fake-apple-app")),
    )

    first = await client.post(
        "/auth/oauth/complete",
        headers=MOBILE,
        json=await oauth_flow(client, "apple", "start", native=True),
    )
    assert first.status_code == 200
    headers = {**MOBILE, **bearer(first.json())}

    # Đăng nhập lại cập nhật mã thu hồi mới nhất.
    exchange.return_value = ExternalIdentity("apple", subject, "fake-apple-web", None, "sealed-new")
    second = await client.post(
        "/auth/oauth/complete",
        headers=MOBILE,
        json=await oauth_flow(client, "apple", "start", native=True),
    )
    assert second.status_code == 200
    stored_refresh = await connection.scalar(
        select(auth_identities.c.encrypted_refresh).where(auth_identities.c.subject == subject)
    )
    assert stored_refresh == "sealed-new"

    # Apple gửi consent-revoked -> xóa encrypted_refresh và đăng xuất mọi phiên.
    notif = await client.post("/auth/oauth/apple/notifications", json={"payload": "signed-jwt"})
    assert notif.status_code == 200
    assert (await client.get("/profiles/me", headers=headers)).status_code == 401
    cleared = await connection.scalar(
        select(auth_identities.c.encrypted_refresh).where(auth_identities.c.subject == subject)
    )
    assert cleared is None

    # Tài khoản vẫn xóa được khi encrypted_refresh đã trống (không bị kẹt ở bước thu hồi).
    exchange.return_value = ExternalIdentity("apple", subject, "fake-apple-app", None, None)
    third = await client.post(
        "/auth/oauth/complete",
        headers=MOBILE,
        json=await oauth_flow(client, "apple", "start", native=True),
    )
    assert third.status_code == 200
    third_headers = {**MOBILE, **bearer(third.json())}
    delete_proof = await oauth_flow(client, "apple", "delete", headers=third_headers, native=True)
    deleted = await client.post(
        "/auth/oauth/complete-delete", headers=third_headers, json=delete_proof
    )
    assert deleted.status_code == 204


# nnkienn: kiểm khớp nonce gốc lẫn SHA-256 hex và giữ đúng ngôn ngữ tiếng Anh khi callback web
@pytest.mark.anyio
async def test_nonce_sha256_and_web_locale_return(auth_case, monkeypatch):
    client, _, _ = auth_case
    raw_nonce = "random-nonce-value-123"
    assert _nonce_matches(raw_nonce, raw_nonce)
    assert _nonce_matches(hashlib.sha256(raw_nonce.encode()).hexdigest(), raw_nonce)
    assert not _nonce_matches("wrong-nonce", raw_nonce)

    await client._transport.app.state.coach_redis.flushdb()
    csrf = (await client.get("/auth/csrf")).json()["csrf_token"]
    identity = ExternalIdentity("google", str(uuid4()), "fake-google-client", fake_email())
    monkeypatch.setattr(OAuthProviders, "_client_id", lambda *_: identity.client_id)
    monkeypatch.setattr(OAuthProviders, "_exchange", AsyncMock(return_value=identity))
    started = await client.post(
        "/auth/oauth/google/start",
        headers={"X-CSRF-Token": csrf},
        json={"locale": "en"},
    )
    assert started.status_code == 200
    callback = await client.get(
        "/auth/oauth/google/callback",
        params={"state": started.json()["state"], "code": "example"},
    )
    assert callback.status_code == 303
    assert callback.headers["location"].endswith("/en/auth/provider-return")
