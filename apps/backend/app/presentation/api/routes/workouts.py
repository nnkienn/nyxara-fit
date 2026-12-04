from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, StringConstraints

from app.domain.workout import Effort, ExerciseAlternatives, Pain, TodayWorkout
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.health_dependencies import Health

router = APIRouter(tags=["Sức khỏe"])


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


# nnkienn: khách xác nhận bài muốn dùng khi đang tập hoặc đang nghỉ giữa hiệp
class WorkoutSwapInput(WorkoutActionInput):
    action: Literal["swap_exercise"]
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)]


# nnkienn: đọc buổi hôm nay của phiên đang đăng nhập
@router.get("/workouts/today", operation_id="getTodayWorkout")
async def get_today_workout(actor: CurrentActor, service: Health) -> TodayWorkout:
    return await service.today_workout(actor)


# nnkienn: đọc danh sách thay thế cho bài đang mở ở buổi tập hôm nay
@router.get("/workouts/today/alternatives", operation_id="listWorkoutExerciseAlternatives")
async def list_workout_exercise_alternatives(
    actor: CurrentActor, service: Health, response: Response,
) -> ExerciseAlternatives:
    response.headers["Cache-Control"] = "no-store"
    return await service.workout_exercise_options(actor)


# nnkienn: ghi một thao tác trong buổi tập và trả bước tiếp theo từ backend
@router.post("/workouts/today/actions", operation_id="updateTodayWorkout")
async def update_today_workout(
    payload: Annotated[
        WorkoutStepInput | FinishWorkoutInput | WorkoutPainInput | WorkoutSwapInput,
        Field(discriminator="action"),
    ],
    actor: CurrentActor,
    service: Health,
) -> TodayWorkout:
    return await service.update_workout(
        actor, payload.plan_id, payload.day, payload.revision, payload.action,
        effort=payload.effort if isinstance(payload, FinishWorkoutInput) else None,
        pain=payload.pain if isinstance(payload, WorkoutPainInput) else None,
        exercise_id=payload.exercise_id if isinstance(payload, WorkoutSwapInput) else None,
    )
