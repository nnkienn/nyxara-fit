from datetime import date, time
from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import (
    BaseModel,
    Field,
    StrictBool,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.domain.health.profile import (
    DisplayGoal,
    HealthProfile,
    HealthStatus,
    Screening,
    ScreeningAnswers,
    Setting,
    StartingGoal,
    StartingGoalSelection,
    TechComfort,
)
from app.domain.nutrition.targets import ActivityLevel, Sex, Targets
from app.domain.training.exercises import Joint
from app.presentation.api.auth_dependencies import Auth, CurrentActor, is_mobile
from app.presentation.api.dependencies import HealthProfiles
from app.presentation.api.routes.auth import DeleteAccountRequest, ManagedLoginRequest
from app.presentation.api.routes.oauth import OAuth, OAuthCompleteRequest

router = APIRouter(tags=["Sức khỏe"])


# nnkienn: yêu cầu đồng ý theo phiên bản nội dung đã hiển thị
class ConsentInput(BaseModel):
    version: Annotated[str, Field(min_length=1, max_length=32)]


# nnkienn: chỉ chấp nhận hai mục tiêu bắt đầu
class StartingGoalInput(BaseModel):
    goal: StartingGoal


# nnkienn: xác thực và chuẩn hóa hồ sơ sức khỏe (gồm mục tiêu "other") ngay tại biên API
class HealthProfileInput(BaseModel):
    sex: Sex
    birth_date: date
    height_cm: Annotated[float, Field(ge=120, le=220, allow_inf_nan=False)]
    weight_kg: Annotated[float, Field(ge=30, le=250, allow_inf_nan=False)]
    activity_level: ActivityLevel
    goal: DisplayGoal
    setting: Setting
    equipment: Annotated[
        frozenset[Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")]], Field(max_length=40)
    ]
    painful_joints: frozenset[Joint]
    level: Annotated[int, Field(ge=1, le=3, strict=True)]
    sessions_per_week: Annotated[int, Field(ge=1, le=7, strict=True)]
    preferred_time: time | None = None
    timezone: Annotated[str, Field(min_length=1, max_length=64)] = "Asia/Ho_Chi_Minh"
    tech_comfort: TechComfort | None = None
    goal_note: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ] | None = None
    setting_note: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ] | None = None

    # nnkienn: giờ nhắc tập được lưu bằng giờ địa phương
    @field_validator("preferred_time")
    @classmethod
    def validate_local_time(cls, value: time | None) -> time | None:
        if value is not None and value.tzinfo is not None:
            raise ValueError("Giờ ưu tiên phải là giờ địa phương.")
        return value

    # nnkienn: quy ước mục tiêu "other" thành stay_healthy kèm ghi chú bắt buộc ngay tại backend
    @model_validator(mode="after")
    def normalize_notes(self) -> Self:
        if self.goal == "other" and not self.goal_note:
            raise ValueError("Hãy mô tả mục tiêu của bạn.")
        if self.setting == "other" and not self.setting_note:
            raise ValueError("Hãy mô tả nơi bạn thường tập.")
        return self

    # nnkienn: tạo bản ghi miền với chuẩn hóa mục tiêu "other" thành stay_healthy
    def to_domain(self) -> HealthProfile:
        data = self.model_dump()
        raw_goal: DisplayGoal = data["goal"]
        data["goal"] = "stay_healthy" if raw_goal == "other" else raw_goal
        data["display_goal"] = raw_goal
        return HealthProfile(**data)


# nnkienn: yêu cầu trả lời rõ có hoặc không cho từng câu sàng lọc
class ScreeningInput(BaseModel):
    chest_pain: StrictBool
    unusual_breathlessness: StrictBool
    dizziness_or_fainting: StrictBool
    heart_disease: StrictBool
    uncontrolled_condition: StrictBool
    pregnant: StrictBool
    recent_injury: StrictBool
    controlled_hypertension: StrictBool
    takes_medication: StrictBool


# nnkienn: đọc bước tiếp theo cho màn hình sức khỏe
@router.get("/profiles/{profile_id}/health", operation_id="getHealthStatus")
async def get_health(
    profile_id: UUID, actor: CurrentActor, service: HealthProfiles,
) -> HealthStatus:
    return await service.status(actor, profile_id)


# nnkienn: dùng cùng đường ghi trong màn bắt đầu và Cài đặt
@router.put("/profiles/{profile_id}/starting-goal", operation_id="saveStartingGoal")
async def save_starting_goal(
    profile_id: UUID, payload: StartingGoalInput, actor: CurrentActor, service: HealthProfiles,
) -> StartingGoalSelection:
    return await service.save_starting_goal(actor, profile_id, payload.goal)


# nnkienn: tệp riêng tư trả thẳng cho chính chủ, không lưu trên máy chủ hay bộ nhớ đệm
@router.get("/profiles/{profile_id}/data", operation_id="downloadMyData")
async def download_data(
    profile_id: UUID, actor: CurrentActor, service: HealthProfiles, response: Response,
) -> dict[str, object]:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Disposition"] = 'attachment; filename="nyxara-fit.json"'
    return await service.export_data(actor, profile_id)


# nnkienn: nhận bằng chứng đăng nhập lại theo phương thức của chính chủ
@router.post("/profiles/{profile_id}/withdraw-consent", status_code=204,
             operation_id="withdrawHealthConsent")
async def withdraw_consent(
    profile_id: UUID, actor: CurrentActor, service: Auth, request: Request, response: Response,
    oauth: OAuth,
    payload: DeleteAccountRequest | OAuthCompleteRequest | ManagedLoginRequest,
) -> None:
    photos = request.app.state.photo_cache
    if isinstance(payload, ManagedLoginRequest):
        await service.withdraw_consent(actor, profile_id, photos, pairing=payload.code)
        response.headers["X-Reminders-Clear"] = "1"
        return
    code = payload.code.get_secret_value() if payload.code else None
    if isinstance(payload, OAuthCompleteRequest):
        identity = await oauth.complete(
            payload.state, payload.verifier, "withdraw", session_id=str(actor.session_id),
            mobile=is_mobile(request), apple_code=payload.apple_code,
            apple_id_token=payload.apple_id_token,
        )
        await service.withdraw_consent(actor, profile_id, photos, identity=identity, code=code)
    else:
        await service.withdraw_consent(
            actor, profile_id, photos, password=payload.password.get_secret_value(), code=code,
        )
    response.headers["X-Reminders-Clear"] = "1"


# nnkienn: xác nhận đồng ý trước khi hỏi dữ liệu sức khỏe
@router.put(
    "/profiles/{profile_id}/health-consent", status_code=204, operation_id="acceptHealthConsent"
)
async def accept_consent(
    profile_id: UUID,
    payload: ConsentInput,
    actor: CurrentActor,
    service: HealthProfiles,
) -> None:
    await service.accept_consent(actor, profile_id, payload.version)


# nnkienn: cập nhật hồ sơ thể chất sau xác minh và đồng ý
@router.put("/profiles/{profile_id}/health", status_code=204, operation_id="saveHealthProfile")
async def save_health(
    profile_id: UUID,
    payload: HealthProfileInput,
    actor: CurrentActor,
    service: HealthProfiles,
    response: Response,
) -> None:
    await service.save_profile(actor, profile_id, payload.to_domain())
    response.headers["X-Reminders-Refresh"] = "1"


# nnkienn: lưu câu trả lời và trả về kết quả sàng lọc
@router.post("/profiles/{profile_id}/screening", operation_id="submitScreening")
async def submit_screening(
    profile_id: UUID,
    payload: ScreeningInput,
    actor: CurrentActor,
    service: HealthProfiles,
    response: Response,
) -> Screening:
    result = await service.screen(actor, profile_id, ScreeningAnswers(**payload.model_dump()))
    response.headers["X-Reminders-Refresh"] = "1"
    return result


# nnkienn: đọc chỉ số đã tính trong domain
@router.get("/targets/{profile_id}", operation_id="getTargets")
async def targets(profile_id: UUID, actor: CurrentActor, service: HealthProfiles) -> Targets:
    return await service.targets(actor, profile_id)
