from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import UIMode
from app.domain.tracking import EventKind
from app.presentation.api.auth_dependencies import Auth, CurrentActor
from app.presentation.api.dependencies import Tracking

router = APIRouter(prefix="/profiles", tags=["Hồ sơ"])


# nnkienn: chỉ trả định danh và chế độ giao diện của hồ sơ
class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    ui_mode: UIMode


# nnkienn: chỉnh một thuộc tính hồ sơ trong phạm vi T18
class ProfileUpdate(BaseModel):
    ui_mode: UIMode


# nnkienn: lấy định danh hồ sơ hiện tại từ phiên web hoặc app
@router.get("/me", response_model=ProfileResponse, operation_id="getMyProfile")
async def my_profile(service: Auth, actor: CurrentActor):
    return await service.get_profile(actor, actor.profile_id)


# nnkienn: xem hồ sơ bằng quyền nạp từ phiên
@router.get("/{profile_id}", response_model=ProfileResponse)
async def get_profile(profile_id: UUID, service: Auth, actor: CurrentActor):
    return await service.get_profile(actor, profile_id)


# nnkienn: kiểm quyền trên cả đường ghi hồ sơ
@router.patch("/{profile_id}", response_model=ProfileResponse)
async def update_profile(
    profile_id: UUID, payload: ProfileUpdate, service: Auth, actor: CurrentActor
):
    return await service.update_profile(actor, profile_id, payload.ui_mode)


# nnkienn: chặn tính năng gia đình trước khi xác minh email
@router.get("/{profile_id}/family-access", status_code=204)
def family_access(profile_id: UUID, actor: CurrentActor) -> None:
    authorize(actor, "family", profile_id)


# nnkienn: từ chối trường tự do và nội dung thẻ
class ProductEventInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: EventKind


# nnkienn: ghi sự kiện trên hồ sơ của người đang đăng nhập
@router.post("/{profile_id}/events", status_code=204, operation_id="recordProductEvent")
async def record_event(
    profile_id: UUID, payload: ProductEventInput, actor: CurrentActor, service: Tracking,
) -> None:
    await service.record_event(actor, profile_id, payload.kind)
