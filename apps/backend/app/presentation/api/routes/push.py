from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.application.authorization import authorize
from app.domain.errors import PushUnavailable
from app.domain.push import (
    PushSubscriptionStatus,
    validate_push_endpoint,
    validate_subscription_key,
)
from app.infrastructure.adapters.health.push import public_push_key
from app.infrastructure.adapters.health.push_store import SQLPushStore
from app.presentation.api.auth_dependencies import CurrentActor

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


# nnkienn: dùng kho đăng ký Web Push trong một session Postgres riêng
async def push_store(request: Request) -> AsyncIterator[SQLPushStore]:
    async with request.app.state.session_factory() as session:
        yield SQLPushStore(session)


PushStore = Annotated[SQLPushStore, Depends(push_store)]


# nnkienn: cho web lấy khóa VAPID và các đăng ký hiện có
@router.get("", operation_id="getPushSubscriptions")
async def get_subscriptions(
    actor: CurrentActor, store: PushStore, request: Request, response: Response,
) -> PushSettingsResponse:
    authorize(actor, "push_preferences", actor.profile_id)
    key = request.app.state.vapid_key
    response.headers["Cache-Control"] = "no-store"
    return PushSettingsResponse(
        public_key=public_push_key(key) if key else None,
        subscriptions=await store.list_for(actor.profile_id),
    )


# nnkienn: ghi hoặc cập nhật cùng endpoint trình duyệt cho đúng chính chủ
@router.put("", operation_id="upsertPushSubscription")
async def subscribe(
    payload: PushSubscriptionInput, actor: CurrentActor, store: PushStore,
    request: Request, response: Response,
) -> PushSubscriptionStatus:
    authorize(actor, "push_preferences", actor.profile_id)
    if request.app.state.vapid_key is None:
        raise PushUnavailable("Máy chủ chưa bật thông báo trên web.")
    response.headers["Cache-Control"] = "no-store"
    return await store.save(
        actor.profile_id, payload.endpoint, payload.keys.p256dh, payload.keys.auth,
    )


# nnkienn: bỏ đăng ký theo mã mà không tiết lộ đăng ký của hồ sơ khác
@router.delete("/{subscription_id}", status_code=204, operation_id="deletePushSubscription")
async def unsubscribe(
    subscription_id: UUID, actor: CurrentActor, store: PushStore,
) -> None:
    authorize(actor, "push_preferences", actor.profile_id)
    await store.remove(actor.profile_id, subscription_id)
