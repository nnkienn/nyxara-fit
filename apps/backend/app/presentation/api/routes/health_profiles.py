from collections.abc import AsyncIterator
from datetime import date, time
from time import perf_counter
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field, StrictBool, StringConstraints, field_validator

from app.application.exercise_questions import ExerciseAnswer
from app.application.health import HealthService
from app.domain.catalog import CatalogExercise, ImageCredit
from app.domain.exercises import Joint
from app.domain.health import (
    HealthProfile,
    HealthStatus,
    Plan,
    Screening,
    ScreeningAnswers,
    Setting,
    TechComfort,
)
from app.domain.nutrition import ActivityLevel, Goal, Sex, Targets
from app.domain.workout import Effort, Pain, TodayWorkout
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.llm.metrics import observe
from app.presentation.api.auth_dependencies import CurrentActor

router = APIRouter(tags=["Sức khỏe"])


# nnkienn: yêu cầu đồng ý theo phiên bản nội dung đã hiển thị
class ConsentInput(BaseModel):
    version: Annotated[str, Field(min_length=1, max_length=32)]


# nnkienn: xác thực hình dạng dữ liệu hồ sơ tại API
class HealthProfileInput(BaseModel):
    sex: Sex
    birth_date: date
    height_cm: Annotated[float, Field(ge=120, le=220, allow_inf_nan=False)]
    weight_kg: Annotated[float, Field(ge=30, le=250, allow_inf_nan=False)]
    activity_level: ActivityLevel
    goal: Goal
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


# nnkienn: chỉ đưa liên kết video đã duyệt vào hợp đồng hiển thị
class ExerciseDetail(BaseModel):
    id: str
    name_vi: str
    steps: tuple[str, ...]
    common_mistake: str
    image_url: str
    image_credit: ImageCredit | None
    video_url: str | None

    # nnkienn: đóng gói hướng dẫn đã duyệt từ kho
    @classmethod
    def from_catalog(cls, entry: CatalogExercise) -> "ExerciseDetail":
        guide = entry.guide
        return cls(
            id=entry.exercise.id,
            name_vi=entry.exercise.name_vi,
            steps=guide.steps,
            common_mistake=guide.common_mistake,
            image_url=guide.image_url,
            image_credit=guide.image_credit,
            video_url=guide.video_url if guide.video_verified else None,
        )


# nnkienn: giới hạn câu hỏi và cho phép thu hẹp kho theo mã bài
class ExerciseQuestionInput(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
    exercise_id: Annotated[
        str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=80)
    ] | None = None


# nnkienn: tạo use case sức khỏe với kho Postgres theo request
async def health_service(request: Request) -> AsyncIterator[HealthService]:
    async with request.app.state.session_factory() as session:
        yield HealthService(SQLHealthStore(session), request.app.state.llm)


Health = Annotated[HealthService, Depends(health_service)]


# nnkienn: đọc bước tiếp theo cho màn hình sức khỏe
@router.get("/profiles/{profile_id}/health", operation_id="getHealthStatus")
async def get_health(profile_id: UUID, actor: CurrentActor, service: Health) -> HealthStatus:
    return await service.status(actor, profile_id)


# nnkienn: xác nhận đồng ý trước khi hỏi dữ liệu sức khỏe
@router.put(
    "/profiles/{profile_id}/health-consent", status_code=204, operation_id="acceptHealthConsent"
)
async def accept_consent(
    profile_id: UUID,
    payload: ConsentInput,
    actor: CurrentActor,
    service: Health,
) -> None:
    await service.accept_consent(actor, profile_id, payload.version)


# nnkienn: cập nhật hồ sơ thể chất sau xác minh và đồng ý
@router.put("/profiles/{profile_id}/health", status_code=204, operation_id="saveHealthProfile")
async def save_health(
    profile_id: UUID,
    payload: HealthProfileInput,
    actor: CurrentActor,
    service: Health,
) -> None:
    await service.save_profile(actor, profile_id, HealthProfile(**payload.model_dump()))


# nnkienn: lưu câu trả lời và trả về kết quả sàng lọc
@router.post("/profiles/{profile_id}/screening", operation_id="submitScreening")
async def submit_screening(
    profile_id: UUID,
    payload: ScreeningInput,
    actor: CurrentActor,
    service: Health,
) -> Screening:
    return await service.screen(actor, profile_id, ScreeningAnswers(**payload.model_dump()))


# nnkienn: đọc chỉ số đã tính trong domain
@router.get("/targets/{profile_id}", operation_id="getTargets")
async def targets(profile_id: UUID, actor: CurrentActor, service: Health) -> Targets:
    return await service.targets(actor, profile_id)


# nnkienn: lấy lộ trình hợp lệ của tuần hiện tại
@router.get("/plans/{profile_id}", operation_id="getPlan")
async def current_plan(profile_id: UUID, actor: CurrentActor, service: Health) -> Plan | None:
    return await service.current_plan(actor, profile_id)


# nnkienn: sinh lộ trình từ hồ sơ và kết quả sàng lọc hiện hành
@router.post("/plans/{profile_id}", operation_id="createPlan")
async def create_plan(profile_id: UUID, actor: CurrentActor, service: Health) -> Plan:
    started = perf_counter()
    plan = await service.create_plan(actor, profile_id)
    observe("create_plan", "served", perf_counter() - started)
    return plan


# nnkienn: client gửi định danh buổi và phiên bản nhận được trước đó
class WorkoutActionInput(BaseModel):
    plan_id: UUID
    day: date
    revision: Annotated[int, Field(ge=0, strict=True)]


# nnkienn: hành động chuyển bước không nhận dữ liệu sức khỏe tự khai khác
class WorkoutStepInput(WorkoutActionInput):
    action: Literal["start", "record_set", "resume", "next"]


# nnkienn: mức mệt tự chấm khi hoàn thành buổi
class FinishWorkoutInput(WorkoutActionInput):
    action: Literal["finish"]
    effort: Effort | None = None


# nnkienn: chọn dấu hiệu hoặc vùng đau từ các giá trị đã định nghĩa
class WorkoutPainInput(WorkoutActionInput):
    action: Literal["report_pain"]
    pain: Pain


# nnkienn: đọc buổi hôm nay của phiên đang đăng nhập
@router.get("/workouts/today", operation_id="getTodayWorkout")
async def get_today_workout(actor: CurrentActor, service: Health) -> TodayWorkout:
    return await service.today_workout(actor)


# nnkienn: ghi một thao tác trong buổi tập và trả bước tiếp theo từ backend
@router.post("/workouts/today/actions", operation_id="updateTodayWorkout")
async def update_today_workout(
    payload: Annotated[
        WorkoutStepInput | FinishWorkoutInput | WorkoutPainInput, Field(discriminator="action")
    ],
    actor: CurrentActor,
    service: Health,
) -> TodayWorkout:
    return await service.update_workout(
        actor, payload.plan_id, payload.day, payload.revision, payload.action,
        effort=payload.effort if isinstance(payload, FinishWorkoutInput) else None,
        pain=payload.pain if isinstance(payload, WorkoutPainInput) else None,
    )


# nnkienn: trả hướng dẫn bài với ảnh và video được duyệt
@router.get("/exercises/{exercise_id}", operation_id="getExercise")
async def exercise_detail(exercise_id: str, actor: CurrentActor, service: Health) -> ExerciseDetail:
    return ExerciseDetail.from_catalog(await service.exercise(actor, exercise_id))


# nnkienn: trả kết quả hỏi đáp có nguồn và tránh cache nội dung cá nhân
@router.post("/exercise-questions", operation_id="askExerciseQuestion")
async def ask_exercise_question(
    payload: ExerciseQuestionInput,
    request: Request,
    response: Response,
    actor: CurrentActor,
    service: Health,
) -> ExerciseAnswer:
    response.headers["Cache-Control"] = "no-store"
    started = perf_counter()
    answer = await service.answer_exercise_question(
        actor, payload.question, payload.exercise_id, request.app.state.exercise_questions,
        request.app.state.auth_limiter.limit_exercise_questions,
    )
    observe("exercise_question", answer.status, perf_counter() - started)
    return answer
