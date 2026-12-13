from dataclasses import dataclass, field
from typing import Literal, Protocol

Provider = Literal["google", "apple"]
OAuthPurpose = Literal["login", "link", "delete", "withdraw"]


# nnkienn: danh tính đã xác minh với mã Apple mã hóa, chỉ adapter đọc được mã
@dataclass(frozen=True)
class ExternalIdentity:
    provider: Provider
    subject: str
    client_id: str
    email: str | None = None
    encrypted_refresh: str | None = field(default=None, repr=False)


# nnkienn: đọc phương thức xác thực để chọn đúng hình thức xác nhận lại
@dataclass(frozen=True)
class SignInMethods:
    password: bool
    managed: bool
    providers: list[Provider]


# nnkienn: thu hồi Apple trước khi xóa tài khoản đã liên kết
class IdentityRevoker(Protocol):
    async def revoke(self, identity: ExternalIdentity) -> None: ...
