from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import Select, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.auth import Account, AuthSession, Challenge, ChallengePurpose, Profile, RefreshToken
from app.infrastructure.adapters.auth.models import (
    auth_sessions,
    challenges,
    household_members,
    households,
    profiles,
    refresh_tokens,
    users,
)


# nnkienn: lưu tài khoản và khoá các thay đổi phiên theo từng người dùng
class SQLAuthStore:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: ghi nhận các thay đổi xác thực trong cùng giao dịch
    def transaction(self):
        return self.db.begin()

    # nnkienn: tạo một hồ sơ cho địa chỉ mới, dùng ràng buộc unique để xử lý đăng ký đồng thời
    async def register_account(self, email: str, password_hash: str) -> Account:
        user_id = await self.db.scalar(
            insert(users)
            .values(
                id=uuid4(),
                email=email,
                password_hash=password_hash,
                role="user",
                email_verified=False,
            )
            .on_conflict_do_nothing(index_elements=[users.c.email])
            .returning(users.c.id)
        )
        if user_id is not None:
            self.db.add(Profile(uuid4(), user_id))
        result = await self.db.execute(
            select(Account).where(users.c.email == email).with_for_update()
        )
        return result.scalar_one()

    # nnkienn: tra tài khoản bằng email chuẩn hoá
    async def account_by_email(self, email: str, *, lock: bool = False) -> Account | None:
        return await self._get_account(select(Account).where(users.c.email == email), lock)

    # nnkienn: tra và khoá tài khoản khi sửa mật khẩu, mã hoặc phiên
    async def account(self, user_id: UUID, *, lock: bool = False) -> Account | None:
        return await self._get_account(select(Account).where(users.c.id == user_id), lock)

    # nnkienn: tuần tự hoá đổi mật khẩu và thu hồi phiên theo tài khoản
    async def _get_account(self, query: Select, lock: bool) -> Account | None:
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        return await self.db.scalar(query)

    # nnkienn: ghi phiên trước refresh và giữ commit về phía use case
    async def add(self, record: AuthSession | RefreshToken | Challenge) -> None:
        self.db.add(record)
        await self.db.flush()

    # nnkienn: đọc trạng thái phiên mới nhất sau khi đã khoá tài khoản
    async def session(self, session_id: UUID) -> AuthSession | None:
        return await self.db.scalar(
            select(AuthSession)
            .where(auth_sessions.c.id == session_id)
            .execution_options(populate_existing=True)
        )

    # nnkienn: đọc trạng thái refresh mới nhất để phát hiện yêu cầu xoay vòng đồng thời
    async def refresh_token(self, digest: str) -> RefreshToken | None:
        return await self.db.scalar(
            select(RefreshToken)
            .where(refresh_tokens.c.digest == digest)
            .execution_options(populate_existing=True)
        )

    # nnkienn: thu hồi tất cả phiên hoặc giữ phiên đang đổi mật khẩu
    async def revoke_sessions(
        self, user_id: UUID, now: datetime, *, keep: UUID | None = None
    ) -> None:
        query = (
            update(AuthSession)
            .where(auth_sessions.c.user_id == user_id, auth_sessions.c.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        if keep is not None:
            query = query.where(auth_sessions.c.id != keep)
        await self.db.execute(query)

    # nnkienn: đọc lượt nhập và hạn dùng mới nhất của mã một lần
    async def challenge(
        self, identifier: UUID | str, purpose: ChallengePurpose
    ) -> Challenge | None:
        key = challenges.c.id if isinstance(identifier, UUID) else challenges.c.digest
        return await self.db.scalar(
            select(Challenge)
            .where(key == identifier, challenges.c.purpose == purpose)
            .execution_options(populate_existing=True)
        )

    # nnkienn: vô hiệu các mã cùng loại và xoá hash mật khẩu tạm sau khi dùng
    async def use_challenges(self, user_id: UUID, now: datetime, purpose: ChallengePurpose) -> None:
        await self.db.execute(
            update(Challenge)
            .where(
                challenges.c.user_id == user_id,
                challenges.c.purpose == purpose,
                challenges.c.used_at.is_(None),
            )
            .values(used_at=now, pending_password_hash=None)
        )

    # nnkienn: lấy hồ sơ theo định danh đặt trong API
    async def profile(self, profile_id: UUID) -> Profile | None:
        return await self.db.get(Profile, profile_id)

    # nnkienn: lấy hồ sơ chính chủ từ tài khoản đã xác thực
    async def profile_for_user(self, user_id: UUID) -> Profile:
        result = await self.db.execute(select(Profile).where(profiles.c.user_id == user_id))
        return result.scalar_one()

    # nnkienn: chỉ nạp quyền với thành viên được quản lý của đúng hộ
    async def managed_profile_ids(self, user_id: UUID) -> frozenset[UUID]:
        result = await self.db.scalars(
            select(profiles.c.id)
            .select_from(
                households.join(household_members)
                .join(users, users.c.id == household_members.c.user_id)
                .join(profiles, profiles.c.user_id == users.c.id)
            )
            .where(households.c.manager_user_id == user_id, users.c.email.is_(None))
        )
        return frozenset(result)
