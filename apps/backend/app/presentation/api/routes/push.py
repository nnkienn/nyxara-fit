from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.domain.push import (
    PushSubscriptionStatus,
    validate_push_endpoint,
    validate_subscription_key,
)
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import Push

router = APIRouter(prefix="/push-subscriptions", tags=["Nhắc tập"])


# nnkienn: khóa mã hóa do PushSubscription.toJSON trả về
class PushKeysInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    p256dh: Annotated[str, Field(max_length=90), AfterValidator(
        lambda value: validate_subscription_key(value, 65),
    )]
    auth: Annotated[str, Field(max_length=24), AfterValidator(
        lambda value: validate_subscription_key(value, 16),
    )]


# nnkienn: nhận thông tin trình duyệt và kiểm phạm vi đích HTTPS trước khi lưu
class PushSubscriptionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: Annotated[str, StringConstraints(max_length=2048),
                        AfterValidator(validate_push_endpoint)]
    keys: PushKeysInput


# nnkienn: trả khóa công khai và mã đăng ký thuộc đúng phiên
class PushSettingsResponse(BaseModel):
    public_key: str | None
    subscriptions: list[PushSubscriptionStatus]


# nnkienn: cho web lấy khóa VAPID và các đăng ký hiện có
@router.get("", operation_id="getPushSubscriptions")
async def get_subscriptions(
    actor: CurrentActor, service: Push, response: Response,
) -> PushSettingsResponse:
    response.headers["Cache-Control"] = "no-store"
    public_key, subscriptions = await service.settings(actor)
    return PushSettingsResponse(public_key=public_key, subscriptions=subscriptions)


# nnkienn: ghi hoặc cập nhật cùng endpoint trình duyệt cho đúng chính chủ
@router.put("", operation_id="upsertPushSubscription")
async def subscribe(
    payload: PushSubscriptionInput, actor: CurrentActor, service: Push, response: Response,
) -> PushSubscriptionStatus:
    response.headers["Cache-Control"] = "no-store"
    return await service.subscribe(actor, payload.endpoint, payload.keys.p256dh, payload.keys.auth)


# nnkienn: bỏ đăng ký theo mã mà không tiết lộ đăng ký của hồ sơ khác
@router.delete("/{subscription_id}", status_code=204, operation_id="deletePushSubscription")
async def unsubscribe(
    subscription_id: UUID, actor: CurrentActor, service: Push,
) -> None:
    await service.unsubscribe(actor, subscription_id)
