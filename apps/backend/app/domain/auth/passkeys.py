from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

WebAuthnJSON = dict[str, Any]
INVALID_PASSKEY_LOGIN = "Không thể đăng nhập bằng passkey. Hãy bắt đầu lại."


# nnkienn: chỉ lưu khóa công khai và thông tin quản lý passkey ở máy chủ
@dataclass
class Passkey:
    id: UUID
    user_id: UUID
    credential_id: bytes = field(repr=False)
    public_key: bytes = field(repr=False)
    sign_count: int
    name: str
    created_at: datetime
    last_used_at: datetime | None = None


# nnkienn: dữ liệu chính chủ được xem trên màn hình bảo mật
@dataclass(frozen=True)
class PasskeyDetails:
    id: UUID
    name: str
    created_at: datetime
    last_used_at: datetime | None

    # nnkienn: bỏ credential id, khóa công khai và bộ đếm khỏi dữ liệu quản lý
    @classmethod
    def from_key(cls, key: Passkey) -> "PasskeyDetails":
        return cls(key.id, key.name, key.created_at, key.last_used_at)


# nnkienn: giao WebAuthn và challenge dùng một lần cho adapter
class PasskeyVerifier(Protocol):
    async def registration_options(
        self,
        user_id: UUID,
        email: str,
        existing: list[Passkey],
        session_id: UUID,
    ) -> WebAuthnJSON: ...

    async def verify_registration(
        self,
        credential: WebAuthnJSON,
        session_id: UUID,
    ) -> tuple[bytes, bytes, int]: ...

    async def login_options(self, browser: str) -> WebAuthnJSON: ...

    async def login_proof(
        self,
        credential: WebAuthnJSON,
        browser: str,
    ) -> tuple[bytes, bytes]: ...

    def verify_login(
        self,
        credential: WebAuthnJSON,
        challenge: bytes,
        key: Passkey,
    ) -> int: ...
