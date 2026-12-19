from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import case, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.auth.accounts import AdminRole
from app.domain.privacy import (
    CLOSED_STATUSES,
    AccountStatus,
    AdminAuditAction,
    AdminAuditEvent,
    AdminAuditPage,
    ConsentEvidence,
    ConsentEvidenceEvent,
    PrivacyRequestRecord,
    PrivacyRequestStatus,
)
from app.infrastructure.adapters.auth.models import profiles, users
from app.infrastructure.adapters.health.models import consent_events
from app.infrastructure.adapters.privacy.models import admin_audit_events, privacy_requests


# nnkienn: chuyển một dòng privacy_requests sang bản ghi miền
def _request_record(row) -> PrivacyRequestRecord:
    return PrivacyRequestRecord(
        id=row.id,
        received_at=row.received_at,
        channel=row.channel,
        kind=row.kind,
        profile_id=row.profile_id,
        identity_verified=row.identity_verified,
        respond_by=row.respond_by,
        complete_by=row.complete_by,
        status=row.status,
        closed_at=row.closed_at,
        handled_by=row.handled_by,
    )


# nnkienn: adapter Postgres cho hàng chờ yêu cầu quyền riêng tư, tra đồng ý và nhật ký admin
class SQLPrivacyAdminStore:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: gom thao tác chính và nhật ký admin trong cùng giao dịch Postgres
    def transaction(self):
        return self.db.begin()

    # nnkienn: ghi một dòng nhật ký thao tác admin chỉ ghi thêm, không lưu email hay nội dung
    async def record_audit(
        self,
        actor_user_id: UUID,
        actor_role: AdminRole,
        action: AdminAuditAction,
        target_kind: str,
        target_id: str,
        occurred_at: datetime,
    ) -> None:
        await self.db.execute(
            insert(admin_audit_events).values(
                id=uuid4(),
                actor_user_id=actor_user_id,
                actor_role=actor_role,
                action=action,
                target_kind=target_kind,
                target_id=target_id,
                occurred_at=occurred_at,
            )
        )

    # nnkienn: liệt kê yêu cầu theo trạng thái và sắp yêu cầu đang mở theo hạn gần nhất
    async def list_requests(
        self, status: PrivacyRequestStatus | None = None,
    ) -> list[PrivacyRequestRecord]:
        c = privacy_requests.c
        closed_rank = case((c.status.in_(tuple(CLOSED_STATUSES)), 1), else_=0)
        active_deadline = case((c.status == "open", c.respond_by), else_=c.complete_by)
        query = select(privacy_requests)
        if status is not None:
            query = query.where(c.status == status)
        query = query.order_by(
            closed_rank.asc(),
            active_deadline.asc(),
            c.complete_by.asc(),
            c.received_at.asc(),
        )
        rows = (await self.db.execute(query)).all()
        return [_request_record(row) for row in rows]

    # nnkienn: lưu yêu cầu quyền riêng tư mới kèm hạn đã tính ở tầng miền
    async def create_request(self, record: PrivacyRequestRecord) -> PrivacyRequestRecord:
        await self.db.execute(
            insert(privacy_requests).values(
                id=record.id,
                received_at=record.received_at,
                channel=record.channel,
                kind=record.kind,
                profile_id=record.profile_id,
                identity_verified=record.identity_verified,
                respond_by=record.respond_by,
                complete_by=record.complete_by,
                status=record.status,
                closed_at=record.closed_at,
                handled_by=record.handled_by,
            )
        )
        return record

    # nnkienn: khóa dòng và cập nhật trạng thái, xác minh danh tính, thời điểm đóng
    async def update_request(
        self,
        request_id: UUID,
        *,
        status: PrivacyRequestStatus | None,
        identity_verified: bool | None,
        handled_by: UUID,
        now: datetime,
    ) -> PrivacyRequestRecord | None:
        c = privacy_requests.c
        current = (
            await self.db.execute(
                select(privacy_requests).where(c.id == request_id).with_for_update()
            )
        ).one_or_none()
        if current is None:
            return None
        new_status: PrivacyRequestStatus = status if status is not None else current.status
        new_verified = (
            identity_verified if identity_verified is not None else current.identity_verified
        )
        if new_status in CLOSED_STATUSES:
            new_closed_at = current.closed_at or now
        else:
            new_closed_at = None
        row = (
            await self.db.execute(
                update(privacy_requests)
                .where(c.id == request_id)
                .values(
                    status=new_status,
                    identity_verified=new_verified,
                    closed_at=new_closed_at,
                    handled_by=handled_by,
                )
                .returning(privacy_requests)
            )
        ).one()
        return _request_record(row)

    # nnkienn: tra bằng chứng đồng ý theo email hoặc profile_id, không đọc bảng sức khoẻ
    async def lookup_consent_evidence(
        self, *, email: str | None, profile_id: UUID | None,
    ) -> ConsentEvidence:
        resolved_profile_id: UUID | None = None
        account_status: AccountStatus = "not_found"
        if email is not None:
            matched = await self.db.scalar(
                select(profiles.c.id)
                .select_from(users.join(profiles, profiles.c.user_id == users.c.id))
                .where(users.c.email == email)
            )
            if matched is not None:
                resolved_profile_id = matched
                account_status = "active"
        if resolved_profile_id is None and profile_id is not None:
            resolved_profile_id = profile_id
            exists_profile = await self.db.scalar(
                select(profiles.c.id).where(profiles.c.id == profile_id)
            )
            if exists_profile is not None:
                account_status = "active"
        if resolved_profile_id is None:
            return ConsentEvidence(profile_id=None, account_status="not_found", events=[])
        rows = (
            await self.db.execute(
                select(
                    consent_events.c.id,
                    consent_events.c.kind,
                    consent_events.c.action,
                    consent_events.c.version,
                    consent_events.c.occurred_at,
                )
                .where(consent_events.c.profile_id == resolved_profile_id)
                .order_by(consent_events.c.occurred_at.desc(), consent_events.c.id.desc())
            )
        ).all()
        events = [
            ConsentEvidenceEvent(
                id=row.id,
                kind=row.kind,
                action=row.action,
                version=row.version,
                occurred_at=row.occurred_at,
            )
            for row in rows
        ]
        if account_status != "active":
            if events:
                account_status = "deleted"
            else:
                return ConsentEvidence(profile_id=None, account_status="not_found", events=[])
        return ConsentEvidence(
            profile_id=resolved_profile_id,
            account_status=account_status,
            events=events,
        )

    # nnkienn: đọc nhật ký thao tác admin phân trang mới nhất trước
    async def list_audit_events(self, *, limit: int, offset: int) -> AdminAuditPage:
        c = admin_audit_events.c
        total = await self.db.scalar(select(func.count()).select_from(admin_audit_events)) or 0
        rows = (
            await self.db.execute(
                select(admin_audit_events)
                .order_by(c.occurred_at.desc(), c.id.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()
        items = [
            AdminAuditEvent(
                id=row.id,
                actor_user_id=row.actor_user_id,
                actor_role=row.actor_role,
                action=row.action,
                target_kind=row.target_kind,
                target_id=row.target_id,
                occurred_at=row.occurred_at,
            )
            for row in rows
        ]
        return AdminAuditPage(total=int(total), limit=limit, offset=offset, items=items)
