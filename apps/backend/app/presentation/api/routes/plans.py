from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Query, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.application.training.training_plan import Plan
from app.domain.health.profile import SessionSchedule
from app.domain.training.progression import Prescription
from app.domain.training.workout import ExerciseAlternatives
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import TrainingPlans
from app.presentation.api.routes.workouts import InitialLoadInput

router = APIRouter(tags=["Sức khỏe"])
PlanPosition = Annotated[int, Path(ge=0)]
PlanRevision = Annotated[int, Field(ge=0, strict=True)]


# nnkienn: chỉ nhận ngày đích và phiên bản lộ trình người dùng đã xem
class SessionScheduleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: date
    revision: PlanRevision


# nnkienn: nhận mã bài đã lọc và phiên bản để tránh ghi đè khi lộ trình mới đổi
class PlanExerciseInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)]
    revision: PlanRevision


# nnkienn: mốc hiệp, lần, tạ theo cùng giới hạn với lúc nhập ở buổi tập
class PlanPrescriptionInput(InitialLoadInput):
    revision: PlanRevision


# nnkienn: thứ tự mới là hoán vị đủ các vị trí của buổi đang xem
class SessionOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    positions: Annotated[list[Annotated[int, Field(ge=0, strict=True)]], Field(min_length=1,
                                                                                 max_length=20)]
    revision: PlanRevision


# nnkienn: lấy lộ trình hợp lệ của tuần hiện tại
@router.get("/plans/{profile_id}", operation_id="getPlan")
async def current_plan(
    profile_id: UUID, actor: CurrentActor, service: TrainingPlans,
) -> Plan | None:
    return await service.current_plan(actor, profile_id)


# nnkienn: sinh lộ trình từ hồ sơ và kết quả sàng lọc hiện hành
@router.post("/plans/{profile_id}", operation_id="createPlan")
async def create_plan(
    profile_id: UUID, actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    plan = await service.create_plan(actor, profile_id)
    response.headers["X-Reminders-Refresh"] = "1"
    return plan


# nnkienn: lựa chọn nghỉ hoặc hoàn tác trên lịch đã xem
class SessionRestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skipped: Annotated[bool, Field(strict=True)]
    revision: PlanRevision


# nnkienn: đánh dấu nghỉ chủ động cho đúng buổi chưa tập
@router.put("/plans/{profile_id}/sessions/{session_id}/rest", operation_id="setSessionRest")
async def set_session_rest(
    profile_id: UUID, session_id: UUID, payload: SessionRestInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    plan = await service.set_session_rest(
        actor, profile_id, session_id, payload.revision, payload.skipped,
    )
    response.headers["X-Reminders-Refresh"] = "1"
    return plan


# nnkienn: trả các ngày có thể dời buổi theo dữ liệu backend
@router.get("/plans/{profile_id}/sessions/{session_id}/schedule", operation_id="getSessionSchedule")
async def get_session_schedule(
    profile_id: UUID, session_id: UUID, actor: CurrentActor,
    service: TrainingPlans, response: Response,
) -> SessionSchedule:
    response.headers["Cache-Control"] = "no-store"
    return await service.schedule_options(actor, profile_id, session_id)


# nnkienn: xác nhận dời buổi chưa tập và trả lộ trình đã đổi
@router.put("/plans/{profile_id}/sessions/{session_id}/schedule", operation_id="rescheduleSession")
async def reschedule_session(
    profile_id: UUID, session_id: UUID, payload: SessionScheduleInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Reminders-Refresh"] = "1"
    return await service.reschedule_session(
        actor, profile_id, session_id, payload.revision, payload.day,
    )


# nnkienn: đọc các bài thay cùng nhóm động tác đã được lọc trước
@router.get("/plans/{profile_id}/sessions/{session_id}/exercises/{position}/alternatives",
            operation_id="listPlanExerciseAlternatives")
async def list_plan_exercise_alternatives(
    profile_id: UUID, session_id: UUID, position: PlanPosition,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> ExerciseAlternatives:
    response.headers["Cache-Control"] = "no-store"
    return await service.plan_exercise_options(actor, profile_id, session_id, position)


# nnkienn: áp dụng lựa chọn thay vào đúng vị trí của buổi chưa tập
@router.put("/plans/{profile_id}/sessions/{session_id}/exercises/{position}",
            operation_id="replacePlanExercise")
async def replace_plan_exercise(
    profile_id: UUID, session_id: UUID, position: PlanPosition, payload: PlanExerciseInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    return await service.replace_planned_exercise(
        actor, profile_id, session_id, position, payload.revision, payload.exercise_id,
    )


# nnkienn: đặt số hiệp, số lần và mức tạ cho bài của buổi chưa tập
@router.put("/plans/{profile_id}/sessions/{session_id}/exercises/{position}/prescription",
            operation_id="setPlanPrescription")
async def set_plan_prescription(
    profile_id: UUID, session_id: UUID, position: PlanPosition, payload: PlanPrescriptionInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    return await service.set_prescription(
        actor, profile_id, session_id, position, payload.revision, Prescription(
            payload.sets, payload.rep_min, payload.rep_max, payload.weight_kg,
            payload.weight_step_kg or 0,
        ),
    )


# nnkienn: bỏ một bài khỏi buổi chưa tập
@router.delete("/plans/{profile_id}/sessions/{session_id}/exercises/{position}",
               operation_id="removePlanExercise")
async def remove_plan_exercise(
    profile_id: UUID, session_id: UUID, position: PlanPosition,
    revision: Annotated[int, Query(ge=0)], actor: CurrentActor, service: TrainingPlans,
    response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    return await service.remove_planned_exercise(actor, profile_id, session_id, position, revision)


# nnkienn: đổi thứ tự bài trong buổi chưa tập
@router.put("/plans/{profile_id}/sessions/{session_id}/order", operation_id="reorderPlanExercises")
async def reorder_plan_exercises(
    profile_id: UUID, session_id: UUID, payload: SessionOrderInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    return await service.reorder_planned_exercises(
        actor, profile_id, session_id, payload.positions, payload.revision,
    )


# nnkienn: các bài được phép thêm, đã lọc chống chỉ định và bài đang có trong buổi
@router.get("/plans/{profile_id}/sessions/{session_id}/additions",
            operation_id="listPlanExerciseAdditions")
async def list_plan_exercise_additions(
    profile_id: UUID, session_id: UUID, actor: CurrentActor, service: TrainingPlans,
    response: Response,
) -> ExerciseAlternatives:
    response.headers["Cache-Control"] = "no-store"
    return await service.addition_options(actor, profile_id, session_id)


# nnkienn: thêm một bài đã lọc vào cuối buổi chưa tập
@router.post("/plans/{profile_id}/sessions/{session_id}/exercises",
             operation_id="addPlanExercise")
async def add_plan_exercise(
    profile_id: UUID, session_id: UUID, payload: PlanExerciseInput,
    actor: CurrentActor, service: TrainingPlans, response: Response,
) -> Plan:
    response.headers["Cache-Control"] = "no-store"
    return await service.add_planned_exercise(
        actor, profile_id, session_id, payload.revision, payload.exercise_id,
    )
