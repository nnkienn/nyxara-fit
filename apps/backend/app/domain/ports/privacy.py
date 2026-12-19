from contextlib import AbstractAsyncContextManager
from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.domain.auth.accounts import AdminRole
from app.domain.privacy import (
    AdminAuditAction,
    AdminAuditPage,
    ConsentEvidence,
    PrivacyRequestRecord,
    PrivacyRequestStatus,
)


# nnkienn: cổng ghi nhật ký thao tác admin trong cùng transaction của thao tác chính
class AdminAuditWriter(Protocol):
    async def record_audit(
        self,
        actor_user_id: UUID,
        actor_role: AdminRole,
        action: AdminAuditAction,
        target_kind: str,
        target_id: str,
        occurred_at: datetime,
    ) -> None: ...


# nnkienn: cổng truy cập hàng chờ yêu cầu quyền riêng tư, bằng chứng đồng ý và nhật ký admin
class PrivacyAdminStore(AdminAuditWriter, Protocol):
    def transaction(self) -> AbstractAsyncContextManager: ...

    async def list_requests(
        self, status: PrivacyRequestStatus | None = None,
    ) -> list[PrivacyRequestRecord]: ...

    async def create_request(self, record: PrivacyRequestRecord) -> PrivacyRequestRecord: ...

    async def update_request(
        self,
        request_id: UUID,
        *,
        status: PrivacyRequestStatus | None,
        identity_verified: bool | None,
        handled_by: UUID,
        now: datetime,
    ) -> PrivacyRequestRecord | None: ...

    async def lookup_consent_evidence(
        self, *, email: str | None, profile_id: UUID | None,
    ) -> ConsentEvidence: ...

    async def list_audit_events(self, *, limit: int, offset: int) -> AdminAuditPage: ...
