from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal
from uuid import UUID

Role = Literal["user", "admin", "content_admin", "privacy_admin"]
AdminRole = Literal["admin", "content_admin", "privacy_admin"]
AdminSection = Literal["content", "privacy"]
WebDestination = Literal["/app", "/admin", "/admin/privacy", "/account/security"]


# nnkienn: mọi vai trò quản trị khác user đều bắt buộc xác thực hai bước
def is_staff(role: Role) -> bool:
    return role != "user"
ChallengePurpose = Literal["verify_email", "reset_password", "mfa_login", "change_email"]
AuthEventKind = Literal[
    "registered",
    "login_succeeded",
    "login_failed",
    "password_changed",
    "password_reset",
    "email_changed",
    "totp_enabled",
    "totp_disabled",
    "sessions_revoked",
    "refresh_reused",
    "passkey_added",
    "passkey_removed",
    "provider_linked",
    "provider_unlinked",
]
UIMode = Literal["simple", "standard"]
Locale = Literal["vi", "en"]


# nnkienn: thông tin tài khoản dùng trong luồng xác thực
@dataclass
class Account:
    id: UUID
    email: str | None
    password_hash: str | None = field(repr=False)
    role: Role
    email_verified: bool
    pro_until: datetime | None = None
    trial_used_at: datetime | None = None
    invite_code: UUID = field(init=False, repr=False, compare=False)
    rewarded_invites: int = 0


# nnkienn: trạng thái phiên để thu hồi access và refresh
@dataclass
class AuthSession:
    id: UUID
    user_id: UUID
    expires_at: datetime
    revoked_at: datetime | None = None
    device_name: str | None = None
    created_at: datetime | None = None
    last_seen_at: datetime | None = None
    mfa_verified: bool = False
    device_digest: str | None = field(default=None, repr=False)


# nnkienn: metadata tối thiểu của yêu cầu, dùng dấu thiết bị chỉ cho thông báo
@dataclass(frozen=True)
class AuthClient:
    ip: str
    ip_prefix: str | None
    device_name: str
    device_id: UUID


# nnkienn: nhật ký chính chủ với địa chỉ IP đã rút gọn
@dataclass(frozen=True)
class AuthEvent:
    id: UUID
    kind: AuthEventKind
    created_at: datetime
    ip_prefix: str | None
    device_name: str | None


# nnkienn: dữ liệu phiên chính chủ được phép xem trên màn bảo mật
@dataclass(frozen=True)
class SessionDetails:
    id: UUID
    device_name: str | None
    created_at: datetime | None
    last_seen_at: datetime | None
    expires_at: datetime
    current: bool
    ip_prefix: str | None = None


# nnkienn: lưu dấu refresh token đã xoay vòng
@dataclass
class RefreshToken:
    digest: str = field(repr=False)
    session_id: UUID
    used_at: datetime | None = None


# nnkienn: mã xác minh hoặc đặt lại mật khẩu chỉ lưu hash
@dataclass
class Challenge:
    id: UUID
    user_id: UUID
    purpose: ChallengePurpose
    digest: str = field(repr=False)
    expires_at: datetime
    pending_password_hash: str | None = field(default=None, repr=False)
    attempts: int = 0
    used_at: datetime | None = None
    target_email: str | None = field(default=None, repr=False)


# nnkienn: khóa TOTP mã hóa, phiên thiết lập và bước đã chấp nhận cuối cùng
@dataclass
class TotpFactor:
    user_id: UUID
    encrypted_secret: str = field(repr=False)
    setup_session_id: UUID | None
    setup_expires_at: datetime | None
    last_step: int | None = None


# nnkienn: bằng chứng đăng nhập sau mật khẩu, dùng một lần để nhập yếu tố thứ hai
@dataclass(frozen=True)
class MfaLogin:
    mfa_challenge: str = field(repr=False)


# nnkienn: trạng thái xác thực hai bước cho màn bảo mật và xác thực lại
@dataclass(frozen=True)
class TotpStatus:
    enabled: bool
    available: bool
    required: bool


# nnkienn: định danh, chế độ giao diện và ngôn ngữ của hồ sơ
@dataclass
class Profile:
    id: UUID
    user_id: UUID
    ui_mode: UIMode = "standard"
    display_name: str | None = None
    locale: Locale = "vi"


# nnkienn: danh tính và trạng thái chờ chính chủ đồng ý trên màn gia đình
@dataclass(frozen=True)
class ManagedProfile:
    id: UUID
    display_name: str | None
    awaiting_consent: bool


# nnkienn: QR và mã nhập tay dùng chung đúng một lượt ghép hồ sơ
@dataclass(frozen=True)
class ManagedInvitation:
    code: str = field(repr=False)
    qr_token: str = field(repr=False)
    expires_at: datetime


# nnkienn: quyền hồ sơ được nạp từ phiên và quan hệ gia đình
@dataclass(frozen=True)
class Actor:
    user_id: UUID
    session_id: UUID
    profile_id: UUID
    email_verified: bool
    managed_profile_ids: frozenset[UUID]
    has_email: bool
    role: Role = "user"
    mfa_verified: bool = False


# nnkienn: thông tin phiên trả về phiên đăng nhập mới hoặc vừa xoay vòng
@dataclass(frozen=True)
class TokenPair:
    profile_id: UUID
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    refresh_expires_at: datetime
    mfa_enrollment_required: bool = False
    device_id: UUID | None = field(default=None, repr=False)
    managed_profile: bool = False
