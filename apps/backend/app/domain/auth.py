from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal
from uuid import UUID

Role = Literal["user", "admin"]
ChallengePurpose = Literal["verify_email", "reset_password"]
UIMode = Literal["simple", "standard"]


# nnkienn: thông tin tài khoản dùng trong luồng xác thực
@dataclass
class Account:
    id: UUID
    email: str | None
    password_hash: str | None = field(repr=False)
    role: Role
    email_verified: bool


# nnkienn: trạng thái phiên để thu hồi access và refresh
@dataclass
class AuthSession:
    id: UUID
    user_id: UUID
    expires_at: datetime
    revoked_at: datetime | None = None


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


# nnkienn: định danh và chế độ giao diện của hồ sơ
@dataclass
class Profile:
    id: UUID
    user_id: UUID
    ui_mode: UIMode = "standard"


# nnkienn: quyền hồ sơ được nạp từ phiên và quan hệ gia đình
@dataclass(frozen=True)
class Actor:
    user_id: UUID
    session_id: UUID
    profile_id: UUID
    email_verified: bool
    managed_profile_ids: frozenset[UUID]
    has_email: bool


# nnkienn: thông tin phiên trả về phiên đăng nhập mới hoặc vừa xoay vòng
@dataclass(frozen=True)
class TokenPair:
    profile_id: UUID
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    refresh_expires_at: datetime
