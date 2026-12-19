from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Actor
from app.domain.errors import DomainError, NotFound
from app.domain.ports.privacy import PrivacyAdminStore
from app.domain.privacy import (
    AdminAuditPage,
    ConsentEvidence,
    PrivacyChannel,
    PrivacyRequestKind,
    PrivacyRequestRecord,
    PrivacyRequestStatus,
    PrivacyRequestView,
    compute_privacy_deadlines,
)


# nnkienn: điều phối hàng chờ yêu cầu quyền riêng tư, tra bằng chứng đồng ý và nhật ký admin
class PrivacyAdminService:
    def __init__(self, store: PrivacyAdminStore) -> None:
        self.store = store

    # nnkienn: liệt kê yêu cầu quyền riêng tư kèm cờ quá hạn và sắp đến hạn tính ở backend
    async def list_requests(
        self, actor: Actor, status: PrivacyRequestStatus | None = None,
    ) -> list[PrivacyRequestView]:
        authorize(actor, "admin_privacy", actor.profile_id)
        now = datetime.now(UTC)
        async with self.store.transaction():
            records = await self.store.list_requests(status)
        return [PrivacyRequestView.from_record(record, now) for record in records]

    # nnkienn: tạo yêu cầu mới, tự tính hạn và ghi nhật ký thao tác trong cùng transaction
    async def create_request(
        self,
        actor: Actor,
        *,
        channel: PrivacyChannel,
        kind: PrivacyRequestKind,
        profile_id: UUID | None = None,
        identity_verified: bool = False,
        received_at: datetime | None = None,
    ) -> PrivacyRequestView:
        authorize(actor, "admin_privacy", actor.profile_id)
        assert actor.role != "user"
        now = datetime.now(UTC)
        received = (
            received_at.astimezone(UTC)
            if received_at is not None and received_at.tzinfo is not None
            else (received_at.replace(tzinfo=UTC) if received_at is not None else now)
        )
        respond_by, complete_by = compute_privacy_deadlines(kind, received)
        record = PrivacyRequestRecord(
            id=uuid4(),
            received_at=received,
            channel=channel,
            kind=kind,
            profile_id=profile_id,
            identity_verified=identity_verified,
            respond_by=respond_by,
            complete_by=complete_by,
            status="open",
            closed_at=None,
            handled_by=actor.user_id,
        )
        async with self.store.transaction():
            saved = await self.store.create_request(record)
            await self.store.record_audit(
                actor.user_id,
                actor.role,
                "create_privacy_request",
                "privacy_request",
                str(saved.id),
                now,
            )
        return PrivacyRequestView.from_record(saved, now)

    # nnkienn: cập nhật trạng thái hoặc xác minh danh tính và ghi nhật ký trong cùng transaction
    async def update_request(
        self,
        actor: Actor,
        request_id: UUID,
        *,
        status: PrivacyRequestStatus | None = None,
        identity_verified: bool | None = None,
    ) -> PrivacyRequestView:
        authorize(actor, "admin_privacy", actor.profile_id)
        assert actor.role != "user"
        if status is None and identity_verified is None:
            raise DomainError("Cần chọn ít nhất một trường để cập nhật.")
        now = datetime.now(UTC)
        async with self.store.transaction():
            updated = await self.store.update_request(
                request_id,
                status=status,
                identity_verified=identity_verified,
                handled_by=actor.user_id,
                now=now,
            )
            if updated is None:
                raise NotFound("Không tìm thấy yêu cầu quyền riêng tư.")
            await self.store.record_audit(
                actor.user_id,
                actor.role,
                "update_privacy_request",
                "privacy_request",
                str(updated.id),
                now,
            )
        return PrivacyRequestView.from_record(updated, now)

    # nnkienn: tra bằng chứng đồng ý và ghi nhật ký đọc dữ liệu cá nhân trong cùng transaction
    async def lookup_consent(
        self, actor: Actor, *, email: str | None = None, profile_id: UUID | None = None,
    ) -> ConsentEvidence:
        authorize(actor, "admin_privacy", actor.profile_id)
        assert actor.role != "user"
        normalized_email = email.strip().casefold() if email else None
        if not normalized_email and profile_id is None:
            raise DomainError("Cần nhập email hoặc mã hồ sơ để tra cứu.")
        now = datetime.now(UTC)
        async with self.store.transaction():
            evidence = await self.store.lookup_consent_evidence(
                email=normalized_email, profile_id=profile_id,
            )
            target_kind = "profile" if evidence.profile_id is not None else "consent_lookup"
            target_id = str(evidence.profile_id) if evidence.profile_id is not None else "not_found"
            await self.store.record_audit(
                actor.user_id,
                actor.role,
                "lookup_consent_evidence",
                target_kind,
                target_id,
                now,
            )
        return evidence

    # nnkienn: đọc nhật ký thao tác admin theo trang, mới nhất trước
    async def list_audit_events(
        self, actor: Actor, *, limit: int = 20, offset: int = 0,
    ) -> AdminAuditPage:
        authorize(actor, "admin_privacy", actor.profile_id)
        async with self.store.transaction():
            return await self.store.list_audit_events(limit=limit, offset=offset)
