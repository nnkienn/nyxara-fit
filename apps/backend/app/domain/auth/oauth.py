from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal, Protocol

Provider = Literal["google", "apple", "facebook"]
OAuthPurpose = Literal["login", "link", "delete", "withdraw"]
OAuthLocale = Literal["vi", "en"]
AppleEventType = Literal["consent-revoked", "email-disabled", "email-enabled", "account-deleted"]
DeletionState = Literal["completed", "not_found"]


# nnkienn: danh tính đã xác minh với mã Apple mã hóa, chỉ adapter đọc được mã
@dataclass(frozen=True)
class ExternalIdentity:
    provider: Provider
    subject: str
    client_id: str
    email: str | None = None
    encrypted_refresh: str | None = field(default=None, repr=False)


# nnkienn: đọc phương thức xác thực để chọn đúng hình thức xác nhận lại
# nnkienn: phương thức đăng nhập, quyền gỡ liên kết và lựa chọn xác thực lại từ backend
@dataclass(frozen=True)
class SignInMethods:
    password: bool
    managed: bool
    providers: list[Provider]
    can_unlink_provider: bool = False
    two_factor_enabled: bool = False
    reauth_providers: list[Provider] = field(default_factory=list)
    can_reauthenticate: bool = True


# nnkienn: sự kiện máy chủ từ Apple để đồng bộ trạng thái thu hồi quyền hoặc xóa Apple ID
@dataclass(frozen=True)
class AppleNotification:
    event_type: AppleEventType
    subject: str
    client_id: str


# nnkienn: trạng thái công khai theo mã xác nhận của yêu cầu xóa dữ liệu từ nhà cung cấp
@dataclass(frozen=True)
class DeletionStatus:
    confirmation_code: str
    provider: Provider
    status: DeletionState
    requested_at: datetime
    completed_at: datetime


# nnkienn: thu hồi Apple trước khi xóa tài khoản hoặc gỡ liên kết
class IdentityRevoker(Protocol):
    async def revoke(self, identity: ExternalIdentity) -> None: ...
