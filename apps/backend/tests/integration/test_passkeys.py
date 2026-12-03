import hashlib
import json
from uuid import uuid4

import cbor2
import pyotp
import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy import select
from test_auth import PASSWORD, fake_email, sign_up, verify
from webauthn.helpers import bytes_to_base64url as encode

from app.config import get_settings
from app.infrastructure.adapters.auth.models import auth_passkeys
from app.presentation.api.auth_dependencies import ACCESS_COOKIE

REGISTER = "/auth/webauthn/register"
LOGIN = "/auth/login/passkey"
KEYS = "/auth/webauthn/credentials"


# nnkienn: authenticator thử dùng chuẩn CBOR, COSE và chữ ký thật
class TestAuthenticator:
    __test__ = False

    # nnkienn: giữ khóa riêng trong authenticator thử và nhớ user handle do server cấp
    def __init__(self, options):
        self.credential_id = uuid4().bytes
        self.private_key = ec.generate_private_key(ec.SECP256R1())
        self.user_handle = options["user"]["id"]
        self.rp_hash = hashlib.sha256(options["rp"]["id"].encode()).digest()
        self.origin = str(get_settings().auth_public_web_url).rstrip("/")

    # nnkienn: tạo phản hồi trình duyệt hợp lệ cho từng loại thao tác
    def credential(self, options, kind, *, sign_count=1, origin=None):
        client_data = json.dumps(
            {
                "type": f"webauthn.{kind}",
                "origin": origin or self.origin,
                "challenge": options["challenge"],
                "crossOrigin": False,
            }
        ).encode()
        identifier = encode(self.credential_id)
        response = {"clientDataJSON": encode(client_data)}
        if kind == "create":
            point = self.private_key.public_key().public_numbers()
            cose_key = {
                1: 2,
                3: -7,
                -1: 1,
                -2: point.x.to_bytes(32),
                -3: point.y.to_bytes(32),
            }
            auth_data = (
                self.rp_hash
                + b"\x45"
                + bytes(4)
                + bytes(16)
                + len(self.credential_id).to_bytes(2)
                + self.credential_id
                + cbor2.dumps(cose_key)
            )
            response["attestationObject"] = encode(
                cbor2.dumps(
                    {
                        "fmt": "none",
                        "authData": auth_data,
                        "attStmt": {},
                    }
                )
            )
        else:
            auth_data = self.rp_hash + b"\x05" + sign_count.to_bytes(4)
            signed = auth_data + hashlib.sha256(client_data).digest()
            response.update(
                authenticatorData=encode(auth_data),
                signature=encode(self.private_key.sign(signed, ec.ECDSA(hashes.SHA256()))),
                userHandle=self.user_handle,
            )
        return {"id": identifier, "rawId": identifier, "type": "public-key", "response": response}


# nnkienn: xác minh địa chỉ trước khi mở phiên trình duyệt với CSRF thật
async def web_account(client, mailbox):
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mailbox.code())).status_code == 204
    csrf = (await client.get("/auth/csrf")).json()["csrf_token"]
    headers = {"X-CSRF-Token": csrf}
    session = await client.post(
        "/auth/login",
        headers=headers,
        json={
            "email": email,
            "password": PASSWORD,
        },
    )
    assert session.status_code == 200
    return headers, session.json()["profile_id"]


# nnkienn: xác nhận đăng ký, passwordless, origin, một lần, thu hồi và xóa cùng tài khoản
@pytest.mark.anyio
async def test_passkey_lifecycle(auth_case):
    client, mailbox, connection = auth_case
    assert (
        await client.post(LOGIN + "/options", headers={"Authorization": "Bearer unused"})
    ).status_code == 403
    assert (await client.get(KEYS)).status_code == 401
    headers, profile_id = await web_account(client, mailbox)
    registration = await client.post(REGISTER + "/options", headers=headers)
    assert registration.status_code == 200
    options = registration.json()
    assert options["authenticatorSelection"]["userVerification"] == "required"
    authenticator = TestAuthenticator(options)
    payload = {"credential": authenticator.credential(options, "create"), "name": "Máy thử Fit"}

    saved = await client.post(REGISTER + "/verify", headers=headers, json=payload)
    assert saved.status_code == 201, saved.text
    key = saved.json()
    assert set(key) == {"id", "name", "created_at", "last_used_at"}
    assert (await client.get(KEYS)).json() == [key]
    assert (
        await client.post(REGISTER + "/verify", headers=headers, json=payload)
    ).status_code == 400
    assert (await client.post("/auth/logout", headers=headers)).status_code == 204

    creation = await client.post(LOGIN + "/options", headers=headers)
    assert creation.headers["Cache-Control"] == "no-store"
    options = creation.json()
    assert not options.get("allowCredentials")
    foreign = authenticator.credential(options, "get", origin="https://example.org")
    assert (await client.post(LOGIN + "/verify", headers=headers, json=foreign)).status_code == 401
    signed = authenticator.credential(options, "get")
    session = await client.post(LOGIN + "/verify", headers=headers, json=signed)
    assert session.status_code == 200, session.text
    assert session.json()["profile_id"] == profile_id
    assert ACCESS_COOKIE in session.cookies
    assert (await client.post(LOGIN + "/verify", headers=headers, json=signed)).status_code == 401
    assert (await client.get(KEYS)).json()[0]["last_used_at"]
    assert await connection.scalar(select(auth_passkeys.c.sign_count)) == 1

    assert (await client.delete(f"{KEYS}/{key['id']}", headers=headers)).status_code == 204
    options = (await client.post(LOGIN + "/options", headers=headers)).json()
    signed = authenticator.credential(options, "get", sign_count=2)
    assert (await client.post(LOGIN + "/verify", headers=headers, json=signed)).status_code == 401

    # Đăng ký lại một khóa mới, rồi kiểm tra FK khi chủ tài khoản tự xóa.
    options = (await client.post(REGISTER + "/options", headers=headers)).json()
    signed = TestAuthenticator(options).credential(options, "create")
    assert (
        await client.post(REGISTER + "/verify", headers=headers, json={"credential": signed})
    ).status_code == 201
    assert (
        await client.post(
            "/auth/delete-account",
            headers=headers,
            json={"password": PASSWORD},
        )
    ).status_code == 204
    assert not await connection.scalar(select(auth_passkeys.c.id))


# nnkienn: kiểm quyền thu hồi, ràng buộc challenge theo phiên và giữ chính sách TOTP
@pytest.mark.anyio
async def test_passkey_keeps_totp_and_registration_session(auth_case):
    client, mailbox, _ = auth_case
    headers, _ = await web_account(client, mailbox)
    setup = await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})
    assert setup.status_code == 200
    code = pyotp.TOTP(setup.json()["secret"]).now()
    enabled = await client.post("/auth/2fa/enable", headers=headers, json={"code": code})
    assert enabled.status_code == 200
    backup_code = enabled.json()["recovery_codes"][0]

    options = (await client.post(REGISTER + "/options", headers=headers)).json()
    authenticator = TestAuthenticator(options)
    payload = {"credential": authenticator.credential(options, "create")}
    saved = await client.post(REGISTER + "/verify", headers=headers, json=payload)
    assert saved.status_code == 201
    key_id = saved.json()["id"]
    options = (await client.post(REGISTER + "/options", headers=headers)).json()
    second = {"credential": TestAuthenticator(options).credential(options, "create")}
    assert (await client.post("/auth/logout", headers=headers)).status_code == 204

    headers, _ = await web_account(client, mailbox)
    assert (await client.delete(f"{KEYS}/{key_id}", headers=headers)).status_code == 404
    assert (
        await client.post(REGISTER + "/verify", headers=headers, json=second)
    ).status_code == 400
    assert (await client.post("/auth/logout", headers=headers)).status_code == 204

    options = (await client.post(LOGIN + "/options", headers=headers)).json()
    signed = authenticator.credential(options, "get")
    challenge = await client.post(LOGIN + "/verify", headers=headers, json=signed)
    assert challenge.status_code == 200
    assert ACCESS_COOKIE not in challenge.cookies
    assert set(challenge.json()) == {"mfa_challenge"}
    result = await client.post(
        "/auth/login/mfa",
        headers=headers,
        json={
            "challenge": challenge.json()["mfa_challenge"],
            "code": backup_code,
        },
    )
    assert result.status_code == 200
    assert ACCESS_COOKIE in result.cookies
