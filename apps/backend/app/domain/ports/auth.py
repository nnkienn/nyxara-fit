from contextlib import AbstractAsyncContextManager
from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.domain.auth.accounts import (
    Account,
    Actor,
    AuthEvent,
    AuthSession,
    Challenge,
    ChallengePurpose,
    ManagedProfile,
    Profile,
    RefreshToken,
    TotpFactor,
)
from app.domain.auth.oauth import DeletionState, DeletionStatus, ExternalIdentity, Provider
from app.domain.auth.passkeys import Passkey
from app.domain.billing import Feature


# nnkienn: giao dịch và đọc ghi tài khoản, phiên, mã và hồ sơ
class AuthStore(Protocol):
    def transaction(self) -> AbstractAsyncContextManager: ...

    # nnkienn: gói tài khoản quản lý và múi giờ hồ sơ
    async def billing_owner(self, actor: Actor, *, lock: bool = False) -> tuple[Account, str]: ...

    # nnkienn: gắn lời mời khi tạo tài khoản
    async def add_referral(self, user_id: UUID, code: UUID) -> None: ...

    # nnkienn: nhận lời mời một lần và khóa người mời
    async def claim_referral(self, user_id: UUID, now: datetime) -> Account | None: ...

    async def register_account(self, email: str, password_hash: str) -> tuple[Account, bool]: ...

    async def account_by_email(self, email: str, *, lock: bool = False) -> Account | None: ...

    async def account(self, user_id: UUID, *, lock: bool = False) -> Account | None: ...

    # nnkienn: đổi email chỉ khi ràng buộc địa chỉ duy nhất cho phép
    async def replace_email(self, user_id: UUID, email: str) -> bool: ...

    # nnkienn: lưu và đọc lịch sử bảo mật của chính chủ
    async def record_event(self, user_id: UUID, event: AuthEvent) -> None: ...

    # nnkienn: lấy các sự kiện mới nhất theo tài khoản
    async def recent_events(self, user_id: UUID) -> list[AuthEvent]: ...

    # nnkienn: tìm thiết bị mới dựa vào dấu của các phiên đã cấp
    async def is_new_device(self, user_id: UUID, digest: str) -> bool: ...

    # nnkienn: xóa tài khoản và toàn bộ dữ liệu thuộc tài khoản trong giao dịch
    async def delete_account(self, user_id: UUID) -> None: ...

    # nnkienn: xoá dữ liệu phụ thuộc nhưng giữ danh tính hồ sơ
    async def reset_profile(self, profile_id: UUID) -> None: ...

    # nnkienn: tra tài khoản theo subject đã xác minh, độc lập với email
    async def identity_account(self, identity: ExternalIdentity) -> Account | None: ...

    # nnkienn: cấp tài khoản mới chỉ khi địa chỉ chưa thuộc ai
    async def create_identity_account(self, email: str) -> Account | None: ...

    # nnkienn: liên kết nhà cung cấp có kiểm ràng buộc unique
    async def add_identity(self, user_id: UUID, identity: ExternalIdentity) -> bool: ...

    # nnkienn: lấy danh tính phục vụ màn bảo mật và thu hồi nhà cung cấp
    async def identities(self, user_id: UUID) -> list[ExternalIdentity]: ...

    # nnkienn: cập nhật client_id và mã thu hồi mới nhất khi đăng nhập lại bằng Apple
    async def update_identity_credentials(
        self, user_id: UUID, identity: ExternalIdentity
    ) -> None: ...

    # nnkienn: gỡ một liên kết nhà cung cấp của chính chủ và trả bản ghi vừa gỡ
    async def remove_identity(
        self, user_id: UUID, provider: Provider
    ) -> ExternalIdentity | None: ...

    # nnkienn: xóa mã thu hồi Apple khi người dùng đã thu hồi quyền từ cài đặt Apple ID
    async def clear_identity_refresh(self, provider: Provider, subject: str) -> UUID | None: ...

    # nnkienn: tra và khóa tài khoản theo danh tính nhà cung cấp cho webhook bên thứ ba
    async def identity_user_id(self, provider: Provider, subject: str) -> UUID | None: ...

    # nnkienn: lưu trạng thái yêu cầu xóa dữ liệu không kèm thông tin định danh cá nhân
    async def record_deletion_request(
        self, confirmation_code: str, provider: Provider, status: DeletionState, now: datetime
    ) -> None: ...

    # nnkienn: tra trạng thái yêu cầu xóa dữ liệu theo mã xác nhận công khai
    async def deletion_request(self, confirmation_code: str) -> DeletionStatus | None: ...

    # nnkienn: khóa tài khoản trước khi đọc bộ đếm và cấp phiên bằng passkey
    async def passkey_account(self, credential_id: bytes) -> Account | None: ...

    # nnkienn: chỉ lấy credential còn tồn tại sau khi đã khóa tài khoản
    async def passkey(self, credential_id: bytes) -> Passkey | None: ...

    # nnkienn: lấy passkey của tài khoản để liệt kê hoặc loại trừ lúc đăng ký
    async def passkeys(self, user_id: UUID) -> list[Passkey]: ...

    # nnkienn: giữ định danh credential duy nhất giữa các tài khoản
    async def add_passkey(self, key: Passkey) -> bool: ...

    # nnkienn: xóa đúng credential của tài khoản đã xác thực
    async def remove_passkey(self, user_id: UUID, key_id: UUID) -> bool: ...

    async def add(self, record: AuthSession | RefreshToken | Challenge | TotpFactor) -> None: ...

    async def session(self, session_id: UUID) -> AuthSession | None: ...

    # nnkienn: chỉ đọc các phiên hiện hành của tài khoản
    async def active_sessions(self, user_id: UUID, now: datetime) -> list[AuthSession]: ...

    # nnkienn: nạp yếu tố xác thực của tài khoản đã được khoá khi ghi
    async def totp_factor(self, user_id: UUID) -> TotpFactor | None: ...

    # nnkienn: gỡ yếu tố và các mã dự phòng liên quan trong giao dịch
    async def delete_totp_factor(self, user_id: UUID) -> None: ...

    # nnkienn: lưu dấu băm mã dự phòng sau khi bật TOTP
    async def add_recovery_codes(self, user_id: UUID, digests: list[str]) -> None: ...

    # nnkienn: khớp và tiêu thụ mã dự phòng trong một thao tác
    async def consume_recovery_code(self, user_id: UUID, digest: str) -> bool: ...

    async def refresh_token(self, digest: str) -> RefreshToken | None: ...

    async def revoke_sessions(
        self, user_id: UUID, now: datetime, *, keep: UUID | None = None
    ) -> None: ...

    async def challenge(
        self, identifier: UUID | str, purpose: ChallengePurpose
    ) -> Challenge | None: ...

    async def use_challenges(
        self, user_id: UUID, now: datetime, purpose: ChallengePurpose
    ) -> None: ...

    async def profile(self, profile_id: UUID) -> Profile | None: ...

    async def profile_for_user(self, user_id: UUID) -> Profile: ...

    async def managed_profile_ids(self, user_id: UUID) -> frozenset[UUID]: ...

    # nnkienn: quản lý hồ sơ con trong phạm vi hộ của chính chủ
    async def managed_profiles(
        self, manager_id: UUID, consent_version: str,
    ) -> list[ManagedProfile]: ...

    # nnkienn: tạo hồ sơ chế độ Đơn giản và gắn vào hộ trong một giao dịch
    async def create_managed_profile(
        self, manager_id: UUID, display_name: str
    ) -> ManagedProfile: ...

    # nnkienn: nạp và khóa tài khoản được quản lý thuộc đúng hộ
    async def managed_account(self, manager_id: UUID, profile_id: UUID) -> Account | None: ...

    # nnkienn: xóa lời mời cũ trước khi tạo mã mới hoặc thu hồi phiên
    async def clear_managed_invites(self, user_id: UUID, now: datetime) -> None: ...

    # nnkienn: ghi hai dấu băm, phát hiện va chạm mã ngắn trong kho chung
    async def add_managed_invite(
        self, user_id: UUID, code: str, qr: str, expires_at: datetime
    ) -> bool: ...

    # nnkienn: chỉ tra và tiêu thụ mã còn hạn
    async def managed_invite(
        self, digest: str, now: datetime, *, consume: bool = False
    ) -> UUID | None: ...


# nnkienn: băm mật khẩu và kiểm tra mật khẩu phổ biến
class Passwords(Protocol):
    async def hash_new(self, password: str) -> str: ...

    async def matches(self, password: str, password_hash: str | None) -> bool: ...


# nnkienn: ký và kiểm tra access token, băm mã ngắn bằng khoá máy chủ
class AuthTokens(Protocol):
    def issue(self, account: Account, session_id: UUID, now: datetime) -> str: ...

    def subject(self, token: str) -> tuple[UUID, UUID]: ...

    def code_digest(self, challenge_id: UUID, code: str) -> str: ...


# nnkienn: hạn chế thử mật khẩu và số lần gửi thư
class AuthRateLimiter(Protocol):
    # nnkienn: giữ lượt theo gói và ngày địa phương
    async def reserve_ai(
        self, profile_id: str, feature: Feature, now: datetime, cap: int, *,
        daily_only: bool = False,
    ) -> None: ...

    # nnkienn: giới hạn cả ảnh hỏng và ảnh đã có kết quả mà không thu lượt ngày
    async def limit_photo_upload(self, profile_id: str) -> None: ...

    # nnkienn: đọc số lượt hôm nay
    async def ai_usage(self, profile_id: str, now: datetime) -> dict[Feature, int]: ...

    async def reserve_login(self, email: str, ip: str) -> str: ...

    async def release_login(self, email: str, ip: str, reservation: str) -> None: ...

    async def reserve_email(self, email: str) -> bool: ...

    # nnkienn: giới hạn phát và xác minh challenge WebAuthn
    async def limit_passkey(self, stage: str, ip: str) -> None: ...


# nnkienn: gửi thư xác thực qua adapter cấu hình từ môi trường
class EmailSender(Protocol):
    async def send(self, to: str, subject: str, body: str) -> None: ...


# nnkienn: giao việc tạo và kiểm mã theo thời gian cho thư viện TOTP
class TotpCodes(Protocol):
    @property
    def available(self) -> bool: ...

    def new_secret(self) -> tuple[str, str]: ...

    def match(self, encrypted: str, code: str, now: datetime, after: int) -> int | None: ...
