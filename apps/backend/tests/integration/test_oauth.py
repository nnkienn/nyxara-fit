from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sqlalchemy import select
from test_auth import MOBILE, bearer, fake_email, login, sign_up, verify

from app.domain.auth.oauth import ExternalIdentity
from app.infrastructure.adapters.auth.models import auth_identities
from app.infrastructure.adapters.auth.oauth import OAuthProviders


# nnkienn: thực hiện lượt OAuth giả qua callback thật để kiểm state và Redis một lần
async def oauth_flow(client, provider, action, *, headers=MOBILE, native=False):
    response = await client.post(
        f"/auth/oauth/{provider}/{action}",
        headers=headers,
        json={"native_apple": native},
    )
    assert response.status_code == 200, response.text
    flow = response.json()
    proof = {"state": flow["state"], "verifier": flow["verifier"]}
    if native:
        assert flow["nonce"] and flow["authorization_url"] is None
        return {**proof, "apple_code": "signed-native-example"}
    if provider == "google":
        assert "code_challenge_method=S256" in flow["authorization_url"]
        callback = await client.get(
            "/auth/oauth/google/callback",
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
