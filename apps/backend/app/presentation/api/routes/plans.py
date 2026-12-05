from datetime import date
from time import perf_counter
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.domain.health import Plan, SessionSchedule
from app.domain.workout import ExerciseAlternatives
from app.infrastructure.adapters.llm.metrics import observe
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import TrainingPlans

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


# nnkienn: lấy lộ trình hợp lệ của tuần hiện tại
@router.get("/plans/{profile_id}", operation_id="getPlan")
async def current_plan(
    profile_id: UUID, actor: CurrentActor, service: TrainingPlans,
) -> Plan | None:
    return await service.current_plan(actor, profile_id)


# nnkienn: sinh lộ trình từ hồ sơ và kết quả sàng lọc hiện hành
@router.post("/plans/{profile_id}", operation_id="createPlan")
async def create_plan(profile_id: UUID, actor: CurrentActor, service: TrainingPlans) -> Plan:
    started = perf_counter()
    plan = await service.create_plan(actor, profile_id)
    observe("create_plan", "served", perf_counter() - started)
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
