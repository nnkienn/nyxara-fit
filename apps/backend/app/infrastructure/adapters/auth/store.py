from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import Select, delete, exists, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.infrastructure.adapters.auth.models import (
    auth_events,
    auth_identities,
    auth_passkeys,
    auth_sessions,
    challenges,
    household_members,
    households,
    managed_invites,
    oauth_deletion_requests,
    profiles,
    recovery_codes,
    referrals,
    refresh_tokens,
    totp_factors,
    users,
)
from app.infrastructure.adapters.health.models import health_consents, health_profiles
from app.infrastructure.adapters.health.store import record_withdrawals


# nnkienn: lưu tài khoản và khoá các thay đổi phiên theo từng người dùng
class SQLAuthStore:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: ghi nhận các thay đổi xác thực trong cùng giao dịch
    def transaction(self):
        return self.db.begin()

    # nnkienn: chỉ đọc múi giờ của hồ sơ đang đăng nhập, lấy gói từ chủ hộ nếu là phiên QR
    async def billing_owner(self, actor: Actor, *, lock: bool = False) -> tuple[Account, str]:
        owner = users.c.id == actor.user_id
        if not actor.has_email:
            owner = users.c.id == (
                select(households.c.manager_user_id)
                .select_from(households.join(household_members))
                .where(household_members.c.user_id == actor.user_id)
                .order_by(households.c.id).limit(1).scalar_subquery()
            )
        timezone = select(health_profiles.c.details["timezone"].astext).where(
            health_profiles.c.profile_id == actor.profile_id
        ).scalar_subquery()
        query = select(Account, timezone).where(owner)
        if lock:
            query = query.with_for_update()
        account, zone = (await self.db.execute(query)).one()
        return account, zone or "Asia/Ho_Chi_Minh"

    # nnkienn: mã sai không tạo quan hệ, khóa chính chặn trùng người được mời
    async def add_referral(self, user_id: UUID, code: UUID) -> None:
        inviter = await self.db.scalar(select(users.c.id).where(users.c.invite_code == code))
        if inviter is not None:
            await self.db.execute(insert(referrals).values(invitee_id=user_id, inviter_id=inviter))

    # nnkienn: đánh dấu trước khi cộng ngày, tuần tự hóa các lượt thưởng cùng chủ
    async def claim_referral(self, user_id: UUID, now: datetime) -> Account | None:
        inviter = await self.db.scalar(
            update(referrals).where(referrals.c.invitee_id == user_id,
                                    referrals.c.rewarded_at.is_(None))
            .values(rewarded_at=now).returning(referrals.c.inviter_id)
        )
        return await self.account(inviter, lock=True) if inviter else None

    # nnkienn: tạo một hồ sơ cho địa chỉ mới, dùng ràng buộc unique để xử lý đăng ký đồng thời
    async def register_account(self, email: str, password_hash: str) -> tuple[Account, bool]:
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
        return result.scalar_one(), user_id is not None

    # nnkienn: tra tài khoản bằng email chuẩn hoá
    async def account_by_email(self, email: str, *, lock: bool = False) -> Account | None:
        return await self._get_account(select(Account).where(users.c.email == email), lock)

    # nnkienn: tra và khoá tài khoản khi sửa mật khẩu, mã hoặc phiên
    async def account(self, user_id: UUID, *, lock: bool = False) -> Account | None:
        return await self._get_account(select(Account).where(users.c.id == user_id), lock)

    # nnkienn: dùng cùng thứ tự khóa tài khoản cho đăng nhập, thu hồi và xóa dữ liệu
    async def passkey_account(self, credential_id: bytes) -> Account | None:
        return await self.db.scalar(
            select(Account)
            .join(auth_passkeys)
            .where(auth_passkeys.c.credential_id == credential_id)
            .with_for_update(of=users)
        )

    # nnkienn: đọc lại credential sau khi có khóa tài khoản để lấy bộ đếm mới nhất
    async def passkey(self, credential_id: bytes) -> Passkey | None:
        return await self.db.scalar(
            select(Passkey).where(auth_passkeys.c.credential_id == credential_id)
        )

    # nnkienn: lấy danh sách passkey giới hạn trong tài khoản đang thao tác
    async def passkeys(self, user_id: UUID) -> list[Passkey]:
        rows = await self.db.scalars(
            select(Passkey)
            .where(auth_passkeys.c.user_id == user_id)
            .order_by(auth_passkeys.c.created_at.desc())
        )
        return list(rows)

    # nnkienn: từ chối chứng thực trùng ngay cả khi hai tài khoản đăng ký đồng thời
    async def add_passkey(self, key: Passkey) -> bool:
        result = await self.db.scalar(
            insert(auth_passkeys)
            .values(
                id=key.id,
                user_id=key.user_id,
                credential_id=key.credential_id,
                public_key=key.public_key,
                sign_count=key.sign_count,
                name=key.name,
                created_at=key.created_at,
            )
            .on_conflict_do_nothing(index_elements=[auth_passkeys.c.credential_id])
            .returning(auth_passkeys.c.id)
        )
        return result is not None

    # nnkienn: chỉ xóa credential của chính chủ dưới khóa tài khoản
    async def remove_passkey(self, user_id: UUID, key_id: UUID) -> bool:
        removed = await self.db.scalar(
            delete(auth_passkeys)
            .where(auth_passkeys.c.user_id == user_id, auth_passkeys.c.id == key_id)
            .returning(auth_passkeys.c.id)
        )
        return removed is not None

    # nnkienn: chống đua khi hai tài khoản xác minh cùng một địa chỉ mới
    async def replace_email(self, user_id: UUID, email: str) -> bool:
        try:
            async with self.db.begin_nested():
                await self.db.execute(
                    update(users)
                    .where(users.c.id == user_id)
                    .values(email=email, email_verified=True)
                )
        except IntegrityError as error:
            if (
                getattr(getattr(error.orig, "diag", None), "constraint_name", None)
                != "users_email_key"
            ):
                raise
            return False
        return True

    # nnkienn: đăng nhập chỉ dùng định danh bất biến của nhà cung cấp đã liên kết
    async def identity_account(self, identity: ExternalIdentity) -> Account | None:
        return await self._get_account(
            select(Account)
            .join(auth_identities)
            .where(
                auth_identities.c.provider == identity.provider,
                auth_identities.c.subject == identity.subject,
            ),
            lock=True,
        )

    # nnkienn: tạo tài khoản mới, trả rỗng nếu địa chỉ đã có kể cả khi chạy đồng thời
    async def create_identity_account(self, email: str) -> Account | None:
        user_id = await self.db.scalar(
            insert(users)
            .values(
                id=uuid4(),
                email=email,
                role="user",
                email_verified=True,
            )
            .on_conflict_do_nothing(index_elements=[users.c.email])
            .returning(users.c.id)
        )
        if user_id is None:
            return None
        self.db.add(Profile(uuid4(), user_id))
        await self.db.flush()
        return await self.db.get(Account, user_id)

    # nnkienn: một tài khoản liên kết tối đa một danh tính cho mỗi nhà cung cấp
    async def add_identity(self, user_id: UUID, identity: ExternalIdentity) -> bool:
        result = await self.db.scalar(
            insert(auth_identities)
            .values(
                provider=identity.provider,
                subject=identity.subject,
                user_id=user_id,
                client_id=identity.client_id,
                encrypted_refresh=identity.encrypted_refresh,
            )
            .on_conflict_do_nothing()
            .returning(auth_identities.c.user_id)
        )
        return result is not None

    # nnkienn: adapter chỉ trả metadata và mã Apple đã mã hóa cho tầng xác thực
    async def identities(self, user_id: UUID) -> list[ExternalIdentity]:
        rows = await self.db.execute(
            select(
                auth_identities.c.provider,
                auth_identities.c.subject,
                auth_identities.c.client_id,
                auth_identities.c.encrypted_refresh,
            )
            .where(auth_identities.c.user_id == user_id)
            .order_by(auth_identities.c.provider)
        )
        return [
            ExternalIdentity(provider, subject, client_id, encrypted_refresh=refresh)
            for provider, subject, client_id, refresh in rows
        ]

    # nnkienn: cập nhật client_id và mã thu hồi Apple khi đăng nhập lại trên thiết bị khác
    async def update_identity_credentials(
        self, user_id: UUID, identity: ExternalIdentity
    ) -> None:
        await self.db.execute(
            update(auth_identities)
            .where(
                auth_identities.c.user_id == user_id,
                auth_identities.c.provider == identity.provider,
                auth_identities.c.subject == identity.subject,
            )
            .values(
                client_id=identity.client_id,
                encrypted_refresh=identity.encrypted_refresh,
            )
        )

    # nnkienn: gỡ một liên kết nhà cung cấp của đúng tài khoản đang khóa
    async def remove_identity(
        self, user_id: UUID, provider: Provider
    ) -> ExternalIdentity | None:
        row = (
            await self.db.execute(
                delete(auth_identities)
                .where(
                    auth_identities.c.user_id == user_id,
                    auth_identities.c.provider == provider,
                )
                .returning(
                    auth_identities.c.provider,
                    auth_identities.c.subject,
                    auth_identities.c.client_id,
                    auth_identities.c.encrypted_refresh,
                )
            )
        ).one_or_none()
        if row is None:
            return None
        return ExternalIdentity(row[0], row[1], row[2], encrypted_refresh=row[3])

    # nnkienn: xóa mã thu hồi đã hết hiệu lực khi nhận thông báo từ Apple
    async def clear_identity_refresh(self, provider: Provider, subject: str) -> UUID | None:
        user_id = await self.identity_user_id(provider, subject)
        if user_id is None:
            return None
        await self.db.execute(
            update(auth_identities)
            .where(
                auth_identities.c.provider == provider,
                auth_identities.c.subject == subject,
            )
            .values(encrypted_refresh=None)
        )
        return user_id

    # nnkienn: khóa tài khoản chủ sở hữu danh tính để webhook xử lý nhất quán
    async def identity_user_id(self, provider: Provider, subject: str) -> UUID | None:
        return await self.db.scalar(
            select(users.c.id)
            .join(auth_identities)
            .where(
                auth_identities.c.provider == provider,
                auth_identities.c.subject == subject,
            )
            .with_for_update(of=users)
        )

    # nnkienn: ghi biên nhận xóa dữ liệu không lưu định danh cá nhân của người dùng
    async def record_deletion_request(
        self, confirmation_code: str, provider: Provider, status: DeletionState, now: datetime
    ) -> None:
        await self.db.execute(
            insert(oauth_deletion_requests).values(
                confirmation_code=confirmation_code,
                provider=provider,
                status=status,
                requested_at=now,
                completed_at=now,
            )
        )

    # nnkienn: trả trạng thái biên nhận xóa dữ liệu cho trang tra cứu công khai
    async def deletion_request(self, confirmation_code: str) -> DeletionStatus | None:
        row = (
            await self.db.execute(
                select(
                    oauth_deletion_requests.c.confirmation_code,
                    oauth_deletion_requests.c.provider,
                    oauth_deletion_requests.c.status,
                    oauth_deletion_requests.c.requested_at,
                    oauth_deletion_requests.c.completed_at,
                ).where(oauth_deletion_requests.c.confirmation_code == confirmation_code)
            )
        ).one_or_none()
        if row is None:
            return None
        return DeletionStatus(*row)

    # nnkienn: chỉ lưu metadata xác thực đã lọc và gắn khóa ngoại để xóa cùng tài khoản
    async def record_event(self, user_id: UUID, event: AuthEvent) -> None:
        await self.db.execute(
            insert(auth_events).values(
                id=event.id,
                user_id=user_id,
                kind=event.kind,
                created_at=event.created_at,
                ip_prefix=event.ip_prefix,
                device_name=event.device_name,
            )
        )

    # nnkienn: giới hạn mỗi lần đọc lịch sử bảo mật ở 50 sự kiện mới nhất
    async def recent_events(self, user_id: UUID) -> list[AuthEvent]:
        result = await self.db.execute(
            select(
                auth_events.c.id,
                auth_events.c.kind,
                auth_events.c.created_at,
                auth_events.c.ip_prefix,
                auth_events.c.device_name,
            )
            .where(auth_events.c.user_id == user_id)
            .order_by(auth_events.c.created_at.desc(), auth_events.c.id)
            .limit(50)
        )
        return [AuthEvent(*row) for row in result]

    # nnkienn: chỉ báo thiết bị mới khi đã có một thiết bị nhận diện trước đó
    async def is_new_device(self, user_id: UUID, digest: str) -> bool:
        prior = select(auth_sessions.c.id).where(
            auth_sessions.c.user_id == user_id, auth_sessions.c.device_digest.is_not(None)
        )
        return bool(
            await self.db.scalar(
                select(
                    exists(prior) & ~exists(prior.where(auth_sessions.c.device_digest == digest))
                )
            )
        )

    # nnkienn: ghi bằng chứng rút đồng ý rồi xóa tài khoản và hồ sơ phụ thuộc mất người quản lý
    async def delete_account(self, user_id: UUID) -> None:
        managed = await self.db.scalars(
            select(users.c.id)
            .where(
                users.c.email.is_(None),
                exists(
                    select(1)
                    .select_from(household_members.join(households))
                    .where(
                        household_members.c.user_id == users.c.id,
                        households.c.manager_user_id == user_id,
                    )
                ),
            )
            .order_by(users.c.id)
            .with_for_update()
        )
        managed_ids = list(managed)
        await self.db.flush()
        now = datetime.now(UTC)
        await record_withdrawals(
            self.db, select(profiles.c.id).where(profiles.c.user_id == user_id), now,
        )
        await self.db.execute(delete(users).where(users.c.id == user_id))
        if managed_ids:
            orphaned = select(users.c.id).where(
                users.c.id.in_(managed_ids),
                ~exists(select(1).where(household_members.c.user_id == users.c.id)),
            )
            await record_withdrawals(
                self.db, select(profiles.c.id).where(profiles.c.user_id.in_(orphaned)), now,
            )
            await self.db.execute(delete(users).where(users.c.id.in_(orphaned)))

    # nnkienn: ghi bằng chứng rút đồng ý rồi dùng cùng CASCADE như xoá tài khoản
    async def reset_profile(self, profile_id: UUID) -> None:
        await record_withdrawals(
            self.db, select(profiles.c.id).where(profiles.c.id == profile_id), datetime.now(UTC),
        )
        row = (await self.db.execute(
            delete(profiles).where(profiles.c.id == profile_id).returning(profiles)
        )).mappings().one()
        await self.db.execute(insert(profiles).values(row))

    # nnkienn: tuần tự hoá đổi mật khẩu và thu hồi phiên theo tài khoản
    async def _get_account(self, query: Select, lock: bool) -> Account | None:
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        return await self.db.scalar(query)

    # nnkienn: ghi phiên trước refresh và giữ commit về phía use case
    async def add(self, record: AuthSession | RefreshToken | Challenge | TotpFactor) -> None:
        self.db.add(record)
        await self.db.flush()

    # nnkienn: đọc trạng thái phiên mới nhất sau khi đã khoá tài khoản
    async def session(self, session_id: UUID) -> AuthSession | None:
        return await self.db.scalar(
            select(AuthSession)
            .where(auth_sessions.c.id == session_id)
            .execution_options(populate_existing=True)
        )

    # nnkienn: lọc các phiên còn dùng được và sắp xếp hoạt động gần nhất
    async def active_sessions(self, user_id: UUID, now: datetime) -> list[AuthSession]:
        sessions = await self.db.scalars(
            select(AuthSession)
            .where(
                auth_sessions.c.user_id == user_id,
                auth_sessions.c.revoked_at.is_(None),
                auth_sessions.c.expires_at > now,
            )
            .order_by(auth_sessions.c.last_seen_at.desc().nulls_last(), auth_sessions.c.id)
        )
        return list(sessions)

    # nnkienn: nạp yếu tố TOTP của tài khoản
    async def totp_factor(self, user_id: UUID) -> TotpFactor | None:
        return await self.db.get(TotpFactor, user_id, populate_existing=True)

    # nnkienn: gỡ yếu tố TOTP và xóa mã dự phòng qua khóa ngoại
    async def delete_totp_factor(self, user_id: UUID) -> None:
        await self.db.execute(delete(TotpFactor).where(totp_factors.c.user_id == user_id))

    # nnkienn: mã dự phòng chỉ được lưu dạng băm theo tài khoản
    async def add_recovery_codes(self, user_id: UUID, digests: list[str]) -> None:
        await self.db.execute(
            insert(recovery_codes), [{"user_id": user_id, "digest": digest} for digest in digests]
        )

    # nnkienn: chỉ một giao dịch tiêu thụ được mã dự phòng đã khớp
    async def consume_recovery_code(self, user_id: UUID, digest: str) -> bool:
        matched = await self.db.scalar(
            delete(recovery_codes)
            .where(recovery_codes.c.user_id == user_id, recovery_codes.c.digest == digest)
            .returning(recovery_codes.c.digest)
        )
        return matched is not None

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
            .values(used_at=now, pending_password_hash=None, target_email=None)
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

    # nnkienn: chỉ hiện hồ sơ con được quản lý bởi tài khoản đang gọi
    async def managed_profiles(
        self, manager_id: UUID, consent_version: str,
    ) -> list[ManagedProfile]:
        owned = await self.managed_profile_ids(manager_id)
        rows = await self.db.execute(
            select(
                profiles.c.id, profiles.c.display_name,
                ~exists(select(1).where(
                    health_consents.c.profile_id == profiles.c.id,
                    health_consents.c.version == consent_version,
                )),
            )
            .where(profiles.c.id.in_(owned))
            .order_by(profiles.c.display_name, profiles.c.id)
        )
        return [ManagedProfile(*row) for row in rows]

    # nnkienn: tạo tài khoản phụ không email, dùng chế độ Đơn giản và gắn đúng hộ
    async def create_managed_profile(self, manager_id: UUID, display_name: str) -> ManagedProfile:
        household = await self.db.scalar(
            select(households.c.id)
            .where(
                households.c.manager_user_id == manager_id,
            )
            .order_by(households.c.id)
            .limit(1)
        )
        if household is None:
            household = uuid4()
            await self.db.execute(
                insert(households).values(id=household, manager_user_id=manager_id)
            )
        user_id, profile_id = uuid4(), uuid4()
        await self.db.execute(insert(users).values(id=user_id, role="user", email_verified=False))
        await self.db.execute(
            insert(profiles).values(
                id=profile_id,
                user_id=user_id,
                ui_mode="simple",
                display_name=display_name,
            )
        )
        await self.db.execute(
            insert(household_members).values(household_id=household, user_id=user_id)
        )
        return ManagedProfile(profile_id, display_name, awaiting_consent=True)

    # nnkienn: kiểm lại quan hệ hộ và khóa tài khoản con trước mọi thao tác ghi
    async def managed_account(self, manager_id: UUID, profile_id: UUID) -> Account | None:
        own_member = (
            select(1)
            .select_from(households.join(household_members))
            .where(
                households.c.manager_user_id == manager_id,
                household_members.c.user_id == users.c.id,
            )
        )
        return await self._get_account(
            select(Account)
            .join(profiles)
            .where(
                profiles.c.id == profile_id,
                users.c.email.is_(None),
                exists(own_member),
            ),
            lock=True,
        )

    # nnkienn: thu hồi lời mời của hồ sơ và giải phóng mã đã hết hạn
    async def clear_managed_invites(self, user_id: UUID, now: datetime) -> None:
        await self.db.execute(
            delete(managed_invites).where(
                or_(
                    managed_invites.c.user_id == user_id,
                    managed_invites.c.expires_at <= now,
                )
            )
        )

    # nnkienn: để ràng buộc unique xử lý va chạm ngẫu nhiên của mã sáu số
    async def add_managed_invite(
        self, user_id: UUID, code: str, qr: str, expires_at: datetime
    ) -> bool:
        row = await self.db.scalar(
            insert(managed_invites)
            .values(
                user_id=user_id,
                code_digest=code,
                qr_digest=qr,
                expires_at=expires_at,
            )
            .on_conflict_do_nothing()
            .returning(managed_invites.c.user_id)
        )
        return row is not None

    # nnkienn: tiêu thụ QR và mã sáu số cùng lúc bằng một DELETE có RETURNING
    async def managed_invite(
        self, digest: str, now: datetime, *, consume: bool = False
    ) -> UUID | None:
        query = (
            delete(managed_invites).returning(managed_invites.c.user_id)
            if consume
            else select(managed_invites.c.user_id)
        )
        return await self.db.scalar(
            query.where(
                or_(managed_invites.c.code_digest == digest, managed_invites.c.qr_digest == digest),
                managed_invites.c.expires_at > now,
            )
        )
