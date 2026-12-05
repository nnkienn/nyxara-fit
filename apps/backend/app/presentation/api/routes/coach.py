from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.application.coach import CoachAnswer, coach_answer
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import ExerciseGuidance, Meals, TodayWorkouts, Tracking

router = APIRouter(prefix="/coach", tags=["AI coach"])


# nnkienn: chỉ nhận tin nhắn và tùy chọn giới hạn vào bài được chọn
class CoachMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
    exercise_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                                  max_length=80)] | None = None


# nnkienn: điều phối chat có quyền theo hồ sơ và dùng chung API ghi xác nhận
@router.post("/messages", operation_id="sendCoachMessage")
async def send_message(
    payload: CoachMessageInput, actor: CurrentActor, guidance: ExerciseGuidance,
    workouts: TodayWorkouts, meals: Meals, tracking: Tracking, request: Request, response: Response,
) -> CoachAnswer:
    state = request.app.state
    response.headers["Cache-Control"] = "no-store"
    return await coach_answer(
        actor, payload.message, payload.exercise_id, guidance, workouts, meals, tracking,
        state.llm, state.exercise_questions, state.auth_limiter.limit_exercise_questions,
    )
