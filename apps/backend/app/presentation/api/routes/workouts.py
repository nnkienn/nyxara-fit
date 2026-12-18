from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.domain.training.progression import Prescription, SetLog
from app.domain.training.workout import Effort, ExerciseAlternatives, Pain, TodayWorkout
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import TodayWorkouts

router = APIRouter(tags=["Sức khỏe"])


# nnkienn: client gửi định danh buổi và phiên bản nhận được trước đó
class WorkoutActionInput(BaseModel):
    plan_id: UUID
    day: date
    revision: Annotated[int, Field(ge=0, strict=True)]


# nnkienn: mốc tập đầu do chính người tập khai báo, dùng cho lần điều chỉnh sau
class InitialLoadInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sets: Annotated[int, Field(strict=True, ge=1, le=30)]
    rep_min: Annotated[int, Field(strict=True, ge=4, le=100)]
    rep_max: Annotated[int, Field(strict=True, ge=4, le=100)]
    weight_kg: Annotated[float, Field(strict=True, gt=0, le=1000)] | None = None
    weight_step_kg: Annotated[float, Field(strict=True, gt=0, le=1000)] | None = None

    # nnkienn: bước tạ bắt buộc với bài dùng tạ và giới hạn số lần của bài không tạ
    @model_validator(mode="after")
    def validate_load(self):
        if self.rep_min > self.rep_max:
            raise ValueError("Số lần tối đa phải từ số lần tối thiểu trở lên.")
        if (self.weight_kg is None) != (self.weight_step_kg is None):
            raise ValueError("Nhập cả mức tạ và bước tạ, hoặc để trống cả hai.")
        if self.weight_kg is None and self.rep_max > 20:
            raise ValueError("Mốc tập không tạ tối đa 20 lần mỗi hiệp.")
        return self


# nnkienn: cho cả client cũ ghi hiệp và client mới ghi số lần, số kg thực tế
class WorkoutStepInput(WorkoutActionInput):
    action: Literal["start", "record_set", "resume", "next", "end_early"]
    effort: Effort | None = None
    reps: Annotated[int, Field(strict=True, ge=1, le=300)] | None = None
    weight_kg: Annotated[float, Field(strict=True, gt=0, le=1000)] | None = None
    seconds: Annotated[int, Field(strict=True, ge=1, le=86400)] | None = None
    client_id: UUID | None = None
    initial_load: InitialLoadInput | None = None

    # nnkienn: nhận số lần cùng mốc tải ban đầu hoặc số kg của hiệp
    @model_validator(mode="after")
    def validate_set(self):
        if self.effort is not None and self.action != "end_early":
            raise ValueError("Chỉ gửi mức mệt khi kết thúc buổi tập.")
        if self.reps is None and (self.weight_kg is not None or self.initial_load is not None):
            raise ValueError("Nhập số lần thực tế của hiệp tập.")
        if self.reps is not None and self.seconds is not None:
            raise ValueError("Chỉ gửi số giây hoặc số lần.")
        if self.action != "record_set" and any(
            value is not None for value in (self.reps, self.seconds, self.client_id)
        ):
            raise ValueError("Chỉ gửi thông tin hiệp khi xác nhận đã tập hiệp đó.")
        return self


# nnkienn: mức mệt tự chấm khi hoàn thành buổi
class FinishWorkoutInput(WorkoutActionInput):
    action: Literal["finish"]
    effort: Effort | None = None


# nnkienn: chọn dấu hiệu hoặc vùng đau từ các giá trị đã định nghĩa
class WorkoutPainInput(WorkoutActionInput):
    action: Literal["report_pain"]
    pain: Pain
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)] | None = None


# nnkienn: khách xác nhận bài muốn dùng khi đang tập hoặc đang nghỉ giữa hiệp
class WorkoutSwapInput(WorkoutActionInput):
    action: Literal["swap_exercise"]
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)]


# nnkienn: nhảy thẳng tới một bài bất kỳ trong buổi tập hôm nay
class WorkoutSelectInput(WorkoutActionInput):
    action: Literal["select_exercise"]
    position: Annotated[int, Field(ge=0, strict=True)]


# nnkienn: xóa một hiệp vừa ghi nhầm của bài đang mở
class WorkoutDeleteSetInput(WorkoutActionInput):
    action: Literal["delete_set"]
    set_index: Annotated[int, Field(ge=0, strict=True)] | None = None


# nnkienn: sửa số lần, mức tạ hoặc số giây của một hiệp đã ghi
class WorkoutUpdateSetInput(WorkoutActionInput):
    action: Literal["update_set"]
    set_index: Annotated[int, Field(ge=0, strict=True)]
    reps: Annotated[int, Field(strict=True, ge=1, le=300)] | None = None
    weight_kg: Annotated[float, Field(strict=True, gt=0, le=1000)] | None = None
    seconds: Annotated[int, Field(strict=True, ge=1, le=86400)] | None = None

    @model_validator(mode="after")
    def validate_edited_set(self):
        if self.reps is None and self.seconds is None:
            raise ValueError("Nhập số lần hoặc số giây của hiệp tập.")
        if self.reps is not None and self.seconds is not None:
            raise ValueError("Chỉ gửi số giây hoặc số lần.")
        return self


# nnkienn: thêm bài từ kho vào buổi tập hôm nay
class WorkoutAddExerciseInput(WorkoutActionInput):
    action: Literal["add_exercise"]
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)]


# nnkienn: xóa một bài khỏi buổi tập hôm nay
class WorkoutRemoveExerciseInput(WorkoutActionInput):
    action: Literal["remove_exercise"]
    position: Annotated[int, Field(ge=0, strict=True)]


# nnkienn: xác nhận người tập bấm nhầm và hiện không có dấu hiệu nguy hiểm
class ClearStopInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirmed_no_symptoms: Literal[True]


# nnkienn: đọc buổi hôm nay và bản xem trước khi tab Tập luyện yêu cầu
@router.get("/workouts/today", operation_id="getTodayWorkout")
async def get_today_workout(
    actor: CurrentActor, service: TodayWorkouts, preview: bool = False,
) -> TodayWorkout:
    return await service.today_workout(actor, preview, mark_active=True)


# nnkienn: đọc danh sách thay thế cho bài đang mở ở buổi tập hôm nay
@router.get("/workouts/today/alternatives", operation_id="listWorkoutExerciseAlternatives")
async def list_workout_exercise_alternatives(
    actor: CurrentActor, service: TodayWorkouts, response: Response,
) -> ExerciseAlternatives:
    response.headers["Cache-Control"] = "no-store"
    return await service.workout_exercise_options(actor)


# nnkienn: ghi một thao tác trong buổi tập và trả bước tiếp theo từ backend
@router.post("/workouts/today/actions", operation_id="updateTodayWorkout")
async def update_today_workout(
    payload: Annotated[
        WorkoutStepInput
        | FinishWorkoutInput
        | WorkoutPainInput
        | WorkoutSwapInput
        | WorkoutSelectInput
        | WorkoutDeleteSetInput
        | WorkoutUpdateSetInput
        | WorkoutAddExerciseInput
        | WorkoutRemoveExerciseInput,
        Field(discriminator="action"),
    ],
    actor: CurrentActor,
    service: TodayWorkouts,
    preview: bool = False,
) -> TodayWorkout:
    recorded = payload if isinstance(payload, WorkoutStepInput) else None
    edited = payload if isinstance(payload, WorkoutUpdateSetInput) else None
    initial = recorded.initial_load if recorded else None
    set_log = (
        SetLog(recorded.reps or 0, recorded.weight_kg, recorded.seconds, recorded.client_id)
        if recorded and (recorded.reps or recorded.seconds or recorded.client_id)
        else SetLog(edited.reps or 0, edited.weight_kg, edited.seconds)
        if edited
        else None
    )
    return await service.update_workout(
        actor, payload.plan_id, payload.day, payload.revision, payload.action,
        effort=(payload.effort if isinstance(payload, FinishWorkoutInput | WorkoutStepInput)
                else None),
        pain=payload.pain if isinstance(payload, WorkoutPainInput) else None,
        exercise_id=(
            payload.exercise_id
            if isinstance(payload, WorkoutSwapInput | WorkoutAddExerciseInput)
            else None
        ),
        set_log=set_log,
        initial_load=Prescription(
            initial.sets, initial.rep_min, initial.rep_max, initial.weight_kg,
            initial.weight_step_kg or 0,
        ) if initial else None,
        expected_pain_exercise_id=(payload.exercise_id
                                   if isinstance(payload, WorkoutPainInput) else None),
        preview=preview,
        position=(
            payload.position
            if isinstance(payload, WorkoutSelectInput | WorkoutRemoveExerciseInput)
            else None
        ),
        set_index=(
            payload.set_index
            if isinstance(payload, WorkoutDeleteSetInput | WorkoutUpdateSetInput)
            else None
        ),
    )


# nnkienn: mở lại buổi tập đã kết thúc trong ngày để tập tiếp mà không mất hiệp đã ghi
@router.post("/workouts/today/reopen", operation_id="reopenTodayWorkout")
async def reopen_today_workout(
    actor: CurrentActor, service: TodayWorkouts, preview: bool = False,
) -> TodayWorkout:
    return await service.reopen_workout(actor, preview)


# nnkienn: mở lại buổi tập trong ngày khi người tập xác nhận đã bấm nhầm báo đau
@router.post("/workouts/today/clear-stop", operation_id="clearTodayWorkoutStop")
async def clear_today_workout_stop(
    payload: ClearStopInput, actor: CurrentActor, service: TodayWorkouts, preview: bool = False,
) -> TodayWorkout:
    _ = payload.confirmed_no_symptoms
    return await service.clear_stopped(actor, preview)
