from functools import partial
from time import perf_counter
from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.application.billing import reserve_ai
from app.application.coach import CoachAnswer, CoachTools, CoachTurn, coach_answer
from app.infrastructure.adapters.llm.metrics import observe
from app.presentation.api.auth_dependencies import Auth, CurrentActor
from app.presentation.api.dependencies import (
    BackupAI,
    ExerciseGuidance,
    Meals,
    TodayWorkouts,
    Tracking,
)

router = APIRouter(prefix="/coach", tags=["AI coach"])


# nnkienn: tin nhắn mới, bài đang xem và tối đa 8 lượt trước do client giữ
class CoachMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)] | None = None
    history: Annotated[list[CoachTurn], Field(max_length=8)] = []


# nnkienn: agent gọi công cụ theo phiên; bữa/cân tự lưu, client hoàn tác bằng API sẵn có
@router.post("/messages", operation_id="sendCoachMessage")
async def send_message(
    payload: CoachMessageInput, auth: Auth, actor: CurrentActor, guidance: ExerciseGuidance,
    workouts: TodayWorkouts, meals: Meals, tracking: Tracking, backup: BackupAI,
    request: Request, response: Response,
) -> CoachAnswer:
    state = request.app.state
    response.headers["Cache-Control"] = "no-store"
    started = perf_counter()
    tools = CoachTools(actor, payload.message, payload.exercise_id, guidance, workouts, meals,
                       tracking, state.exercise_retriever)
    answer = await coach_answer(
        tools, payload.history, state.llm, backup,
        partial(reserve_ai, auth.store, auth.limiter, actor, "coach"),
    )
    observe("coach_message", answer.status, perf_counter() - started)
    return answer
