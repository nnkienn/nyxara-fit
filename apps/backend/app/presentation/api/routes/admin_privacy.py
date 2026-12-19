from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, EmailStr, StrictBool

from app.domain.privacy import (
    AdminAuditPage,
    ConsentEvidence,
    PrivacyChannel,
    PrivacyRequestKind,
    PrivacyRequestStatus,
    PrivacyRequestView,
)
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import PrivacyAdmin

router = APIRouter(prefix="/admin/privacy", tags=["Quản trị quyền riêng tư"])


# nnkienn: dữ liệu tạo yêu cầu quyền riêng tư, không có trường ghi chú tự do
class PrivacyRequestCreateInput(BaseModel):
    channel: PrivacyChannel
    kind: PrivacyRequestKind
    profile_id: UUID | None = None
    identity_verified: StrictBool = False
    received_at: datetime | None = None


# nnkienn: dữ liệu cập nhật trạng thái hoặc xác minh danh tính cho yêu cầu
class PrivacyRequestUpdateInput(BaseModel):
    status: PrivacyRequestStatus | None = None
    identity_verified: StrictBool | None = None


# nnkienn: tiêu chí tra cứu bằng chứng đồng ý, truyền trong body để tránh email vào log URL
class ConsentLookupInput(BaseModel):
    email: EmailStr | None = None
    profile_id: UUID | None = None


# nnkienn: liệt kê hàng chờ yêu cầu quyền riêng tư kèm cờ quá hạn từ backend
@router.get("/requests", operation_id="listPrivacyRequests")
async def list_privacy_requests(
    response: Response,
    actor: CurrentActor,
    service: PrivacyAdmin,
    status: PrivacyRequestStatus | None = None,
) -> list[PrivacyRequestView]:
    response.headers["Cache-Control"] = "no-store"
    return await service.list_requests(actor, status)


# nnkienn: tiếp nhận yêu cầu quyền riêng tư mới và tính hạn theo NĐ 356
@router.post("/requests", status_code=201, operation_id="createPrivacyRequest")
async def create_privacy_request(
    payload: PrivacyRequestCreateInput,
    response: Response,
    actor: CurrentActor,
    service: PrivacyAdmin,
) -> PrivacyRequestView:
    response.headers["Cache-Control"] = "no-store"
    return await service.create_request(
        actor,
        channel=payload.channel,
        kind=payload.kind,
        profile_id=payload.profile_id,
        identity_verified=payload.identity_verified,
        received_at=payload.received_at,
    )


# nnkienn: cập nhật trạng thái xử lý yêu cầu quyền riêng tư
@router.patch("/requests/{request_id}", operation_id="updatePrivacyRequest")
async def update_privacy_request(
    request_id: UUID,
    payload: PrivacyRequestUpdateInput,
    response: Response,
    actor: CurrentActor,
    service: PrivacyAdmin,
) -> PrivacyRequestView:
    response.headers["Cache-Control"] = "no-store"
    return await service.update_request(
        actor,
        request_id,
        status=payload.status,
        identity_verified=payload.identity_verified,
    )


# nnkienn: tra bằng chứng đồng ý theo email hoặc profile_id và ghi nhật ký thao tác
@router.post("/consents/lookup", operation_id="lookupConsentEvidence")
async def lookup_consent_evidence(
    payload: ConsentLookupInput,
    response: Response,
    actor: CurrentActor,
    service: PrivacyAdmin,
) -> ConsentEvidence:
    response.headers["Cache-Control"] = "no-store"
    return await service.lookup_consent(
        actor, email=str(payload.email) if payload.email else None, profile_id=payload.profile_id,
    )


# nnkienn: xem nhật ký thao tác quản trị phân trang mới nhất trước
@router.get("/audit-events", operation_id="listAdminAuditEvents")
async def list_admin_audit_events(
    response: Response,
    actor: CurrentActor,
    service: PrivacyAdmin,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminAuditPage:
    response.headers["Cache-Control"] = "no-store"
    return await service.list_audit_events(actor, limit=limit, offset=offset)
