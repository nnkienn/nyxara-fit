import hashlib
import json
import secrets
from urllib.parse import urlsplit
from uuid import UUID

from redis.asyncio import Redis
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app.domain.auth.passkeys import INVALID_PASSKEY_LOGIN, Passkey, WebAuthnJSON
from app.domain.errors import InvalidAuthInput, Unauthenticated

TIMEOUT = 300
INVALID_REGISTRATION = "Không thể đăng ký passkey. Hãy bắt đầu lại."


# nnkienn: giới hạn WebAuthn vào đúng origin và hostname của frontend Fit
class WebAuthnPasskeys:
    # nnkienn: lấy origin từ cấu hình tin cậy, không lấy từ header của request
    def __init__(self, public_url: str, redis: Redis) -> None:
        url = urlsplit(public_url)
        self.rp_id = url.hostname or ""
        default_port = 443 if url.scheme == "https" else 80
        port = f":{url.port}" if url.port and url.port != default_port else ""
        host = f"[{self.rp_id}]" if ":" in self.rp_id else self.rp_id
        self.origin = f"{url.scheme}://{host}{port}"
        self.redis = redis

    # nnkienn: challenge chỉ lưu hash và thuộc một phiên hoặc một trình duyệt
    @staticmethod
    def _key(scope: str, challenge: bytes) -> str:
        digest = hashlib.sha256(challenge).hexdigest()
        return f"fit:auth:passkey:{scope}:{digest}"

    # nnkienn: phát tùy chọn tạo credential có thể khám phá và yêu cầu xác minh người dùng
    async def registration_options(
        self,
        user_id: UUID,
        email: str,
        existing: list[Passkey],
        session_id: UUID,
    ) -> WebAuthnJSON:
        options = generate_registration_options(
            rp_id=self.rp_id,
            rp_name="Nyxara Fit",
            user_id=user_id.bytes,
            user_name=email,
            challenge=secrets.token_bytes(32),
            timeout=TIMEOUT * 1000,
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.REQUIRED,
                user_verification=UserVerificationRequirement.REQUIRED,
            ),
            exclude_credentials=[
                PublicKeyCredentialDescriptor(id=key.credential_id) for key in existing
            ],
        )
        await self.redis.set(
            self._key(f"register:{session_id}", options.challenge), "1", ex=TIMEOUT
        )
        return json.loads(options_to_json(options))

    # nnkienn: phát challenge passwordless giống nhau cho mọi trình duyệt chưa đăng nhập
    async def login_options(self, browser: str) -> WebAuthnJSON:
        options = generate_authentication_options(
            rp_id=self.rp_id,
            challenge=secrets.token_bytes(32),
            timeout=TIMEOUT * 1000,
            user_verification=UserVerificationRequirement.REQUIRED,
        )
        await self.redis.set(self._key(f"login:{browser}", options.challenge), "1", ex=TIMEOUT)
        return json.loads(options_to_json(options))

    # nnkienn: kiểm tra dữ liệu trình duyệt và tiêu thụ challenge trong một thao tác Redis
    async def _consume(self, credential: WebAuthnJSON, scope: str) -> bytes:
        data = json.loads(base64url_to_bytes(credential["response"]["clientDataJSON"]))
        challenge = base64url_to_bytes(data["challenge"])
        if (
            len(challenge) != 32
            or data.get("crossOrigin", False) is not False
            or data.get("topOrigin", self.origin) != self.origin
            or data.get("origin") != self.origin
            or not await self.redis.getdel(self._key(scope, challenge))
        ):
            raise ValueError("Invalid ceremony")
        return challenge

    # nnkienn: lấy khóa công khai và bộ đếm sau khi thư viện kiểm tra attestation
    async def verify_registration(
        self,
        credential: WebAuthnJSON,
        session_id: UUID,
    ) -> tuple[bytes, bytes, int]:
        try:
            challenge = await self._consume(credential, f"register:{session_id}")
            result = verify_registration_response(
                credential=credential,
                expected_challenge=challenge,
                expected_rp_id=self.rp_id,
                expected_origin=self.origin,
                require_user_verification=True,
            )
        except (KeyError, TypeError, ValueError, WebAuthnException) as error:
            raise InvalidAuthInput(INVALID_REGISTRATION) from error
        return result.credential_id, result.credential_public_key, result.sign_count

    # nnkienn: lấy credential id sau khi đã tiêu thụ challenge của đúng trình duyệt
    async def login_proof(self, credential: WebAuthnJSON, browser: str) -> tuple[bytes, bytes]:
        try:
            challenge = await self._consume(credential, f"login:{browser}")
            return base64url_to_bytes(credential["rawId"]), challenge
        except (KeyError, TypeError, ValueError, WebAuthnException) as error:
            raise Unauthenticated(INVALID_PASSKEY_LOGIN) from error

    # nnkienn: kiểm khóa công khai, RP ID, chữ ký, user handle, UV và bộ đếm
    def verify_login(self, credential: WebAuthnJSON, challenge: bytes, key: Passkey) -> int:
        try:
            if credential["response"].get("userHandle") != bytes_to_base64url(key.user_id.bytes):
                raise ValueError("Invalid user handle")
            result = verify_authentication_response(
                credential=credential,
                expected_challenge=challenge,
                expected_rp_id=self.rp_id,
                expected_origin=self.origin,
                credential_public_key=key.public_key,
                credential_current_sign_count=key.sign_count,
                require_user_verification=True,
            )
        except (KeyError, TypeError, ValueError, WebAuthnException) as error:
            raise Unauthenticated(INVALID_PASSKEY_LOGIN) from error
        return result.new_sign_count
