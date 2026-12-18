from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.application.push import Action, ReminderView
from app.domain.push import (
    PushSubscriptionStatus,
    ReminderOptions,
    validate_push_endpoint,
    validate_subscription_key,
)
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import Push

router = APIRouter(tags=["Nhắc tập"])


Clock = Annotated[str, StringConstraints(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")]


# nnkienn: buộc chọn ít nhất một thứ, giờ yên tĩnh đủ cặp và không trùng nhau
class ReminderForm(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    preferred_time: Clock
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(min_length=1, max_length=7)
    quiet_start: Clock | None
    quiet_end: Clock | None
    stories: bool
    locale: Literal["vi", "en"]
    daily_checkin: bool = True
    daily_checkin_time: Clock = "20:30"

    # nnkienn: chặn lịch mâu thuẫn ngay tại biên API
    @model_validator(mode="after")
    def validate_schedule(self) -> Self:
        if len(set(self.weekdays)) != len(self.weekdays):
            raise ValueError("Ngày nhắc bị trùng.")
        if self.quiet_start or self.quiet_end:
            if not self.quiet_start or not self.quiet_end or self.quiet_start == self.quiet_end:
                raise ValueError("Khoảng yên tĩnh cần hai giờ khác nhau.")
        return self

    # nnkienn: giờ nhắc thuộc hồ sơ, các tùy chọn còn lại thuộc lịch
    def options(self) -> ReminderOptions:
        return ReminderOptions(
            tuple(sorted(self.weekdays)), self.stories, self.quiet_start,
            self.quiet_end, self.locale, self.daily_checkin, self.daily_checkin_time,
        )


# nnkienn: thay đổi theo phiên bản để thao tác cũ không tự bật lại
class ReminderChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Action
    revision: int | None = Field(default=None, ge=0, strict=True)
    form: ReminderForm | None = None


# nnkienn: đọc trạng thái cài đặt và xác minh đích của lời nhắc đã bấm
@router.get("/me/notification-preferences", operation_id="getReminderPreferences")
async def get_preferences(
    actor: CurrentActor, service: Push, response: Response, opened: UUID | None = None,
) -> ReminderView:
    response.headers["Cache-Control"] = "no-store"
    return await service.preferences(actor, opened=opened)


# nnkienn: cập nhật lịch hoặc cấp một lần nhắc cho máy đang được chọn
@router.patch("/me/notification-preferences", operation_id="changeReminderPreferences")
async def change_preferences(
    payload: ReminderChange, actor: CurrentActor, service: Push, response: Response,
) -> ReminderView:
    response.headers["Cache-Control"] = "no-store"
    form = payload.form
    return await service.preferences(
        actor, action=payload.action, revision=payload.revision,
        options=form.options() if form else None,
        preferred_time=form.preferred_time if form else None,
    )


# nnkienn: danh sách mã mục hộp chuông cần đánh dấu đã đọc
class MarkReadInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_ids: Annotated[list[Annotated[str, StringConstraints(min_length=1, max_length=120)]],
                        Field(max_length=60)] = []
    all: bool = False


# nnkienn: lưu trạng thái đã đọc hộp chuông theo hồ sơ để web và app đồng bộ
@router.post("/me/notifications/read", operation_id="markNotificationsRead")
async def mark_notifications_read(
    payload: MarkReadInput, actor: CurrentActor, service: Push, response: Response,
) -> ReminderView:
    response.headers["Cache-Control"] = "no-store"
    return await service.mark_inbox_read(actor, payload.item_ids, mark_all=payload.all)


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
    revision: int = Field(ge=0, strict=True)
    form: ReminderForm | None = None


# nnkienn: trả khóa công khai và mã đăng ký thuộc đúng phiên
class PushSettingsResponse(BaseModel):
    public_key: str | None
    subscriptions: list[PushSubscriptionStatus]


# nnkienn: cho web lấy khóa VAPID và các đăng ký hiện có
@router.get("/push-subscriptions", operation_id="getPushSubscriptions")
async def get_subscriptions(
    actor: CurrentActor, service: Push, response: Response,
) -> PushSettingsResponse:
    response.headers["Cache-Control"] = "no-store"
    public_key, subscriptions = await service.settings(actor)
    return PushSettingsResponse(public_key=public_key, subscriptions=subscriptions)


# nnkienn: ghi hoặc cập nhật cùng endpoint trình duyệt cho đúng chính chủ
@router.put("/push-subscriptions", operation_id="upsertPushSubscription")
async def subscribe(
    payload: PushSubscriptionInput, actor: CurrentActor, service: Push, response: Response,
) -> PushSubscriptionStatus:
    response.headers["Cache-Control"] = "no-store"
    form = payload.form
    return await service.subscribe(
        actor, payload.endpoint, payload.keys.p256dh, payload.keys.auth, payload.revision,
        form.options() if form else None, form.preferred_time if form else None,
    )


# nnkienn: bỏ đăng ký theo mã mà không tiết lộ đăng ký của hồ sơ khác
@router.delete("/push-subscriptions/{subscription_id}", status_code=204,
               operation_id="deletePushSubscription")
async def unsubscribe(
    subscription_id: UUID, actor: CurrentActor, service: Push,
) -> None:
    await service.unsubscribe(actor, subscription_id)
