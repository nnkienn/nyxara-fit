from datetime import date, datetime
from typing import Self
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, model_validator

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Actor, Locale, Profile, UIMode
from app.domain.errors import DomainError
from app.domain.tracking import EventKind
from app.presentation.api.auth_dependencies import Auth, CurrentActor
from app.presentation.api.dependencies import HealthProfiles, Tracking

router = APIRouter(prefix="/profiles", tags=["Hồ sơ"])


# nnkienn: đường dẫn tài liệu công khai theo ngôn ngữ lấy từ cấu hình máy chủ
class PublicDocUrls(BaseModel):
    privacy: str
    terms: str
    guide: str
    faq: str


# nnkienn: cấu hình công khai cho ứng dụng khi chưa đăng nhập
class PublicUrlsByLocale(BaseModel):
    vi: PublicDocUrls
    en: PublicDocUrls


# nnkienn: ghép đường dẫn tài liệu công khai theo gốc web đã cấu hình ở backend
def build_public_urls(base_url: str) -> PublicUrlsByLocale:
    origin = base_url.rstrip("/")
    return PublicUrlsByLocale(
        vi=PublicDocUrls(
            privacy=f"{origin}/privacy",
            terms=f"{origin}/terms",
            guide=f"{origin}/huong-dan-bat-dau",
            faq=f"{origin}/cau-hoi-thuong-gap",
        ),
        en=PublicDocUrls(
            privacy=f"{origin}/en/privacy",
            terms=f"{origin}/en/terms",
            guide=f"{origin}/en/getting-started",
            faq=f"{origin}/en/faq",
        ),
    )


# nnkienn: trả hồ sơ kèm ngày địa phương, múi giờ, quyền gia đình và link công khai từ backend
class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    ui_mode: UIMode
    locale: Locale = "vi"
    today: date
    timezone: str = "Asia/Ho_Chi_Minh"
    can_manage_family: bool = False
    public_urls: PublicUrlsByLocale


# nnkienn: cho phép cập nhật chế độ giao diện hoặc ngôn ngữ hồ sơ
class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ui_mode: UIMode | None = None
    locale: Locale | None = None

    @model_validator(mode="after")
    def require_change(self) -> Self:
        if self.ui_mode is None and self.locale is None:
            raise ValueError("Cần gửi ít nhất một thuộc tính hồ sơ để cập nhật.")
        return self


# nnkienn: kiểm tra quyền gia đình không làm vỡ request đọc hồ sơ
def _can_manage_family(actor: Actor, profile_id: UUID) -> bool:
    try:
        authorize(actor, "family", profile_id)
    except DomainError:
        return False
    return True


# nnkienn: đóng gói hồ sơ kèm ngày địa phương và đường dẫn công khai từ máy chủ
async def _profile_response(
    request: Request, actor: Actor, profile: Profile, health_service: HealthProfiles,
) -> ProfileResponse:
    timezone = "Asia/Ho_Chi_Minh"
    async with health_service.store.transaction():
        saved = await health_service.store.health_profile(profile.id)
        if saved is not None:
            timezone = saved[0].timezone
    today = datetime.now(ZoneInfo(timezone)).date()
    return ProfileResponse(
        id=profile.id,
        ui_mode=profile.ui_mode,
        locale=profile.locale,
        today=today,
        timezone=timezone,
        can_manage_family=_can_manage_family(actor, profile.id),
        public_urls=build_public_urls(str(request.app.state.settings.auth_public_web_url)),
    )


# nnkienn: trả đường dẫn công khai cho màn đăng nhập trước khi có phiên
@router.get("/public-urls", response_model=PublicUrlsByLocale, operation_id="getPublicUrls")
def public_urls(request: Request) -> PublicUrlsByLocale:
    return build_public_urls(str(request.app.state.settings.auth_public_web_url))


# nnkienn: lấy định danh hồ sơ hiện tại từ phiên web hoặc app
@router.get("/me", response_model=ProfileResponse, operation_id="getMyProfile")
async def my_profile(
    request: Request, service: Auth, health: HealthProfiles, actor: CurrentActor,
) -> ProfileResponse:
    profile = await service.get_profile(actor, actor.profile_id)
    return await _profile_response(request, actor, profile, health)


# nnkienn: xem hồ sơ bằng quyền nạp từ phiên
@router.get("/{profile_id}", response_model=ProfileResponse)
async def get_profile(
    profile_id: UUID, request: Request, service: Auth, health: HealthProfiles, actor: CurrentActor,
) -> ProfileResponse:
    profile = await service.get_profile(actor, profile_id)
    return await _profile_response(request, actor, profile, health)


# nnkienn: kiểm quyền trên cả đường ghi hồ sơ
@router.patch("/{profile_id}", response_model=ProfileResponse)
async def update_profile(
    profile_id: UUID, payload: ProfileUpdate, request: Request, service: Auth,
    health: HealthProfiles, actor: CurrentActor,
) -> ProfileResponse:
    profile = await service.update_profile(
        actor, profile_id, ui_mode=payload.ui_mode, locale=payload.locale,
    )
    return await _profile_response(request, actor, profile, health)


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
