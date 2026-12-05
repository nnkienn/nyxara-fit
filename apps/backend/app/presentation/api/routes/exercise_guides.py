from time import perf_counter
from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field, StringConstraints

from app.application.exercise_questions import ExerciseAnswer
from app.domain.catalog import CatalogExercise, ImageCredit
from app.infrastructure.adapters.llm.metrics import observe
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import ExerciseGuidance

router = APIRouter(tags=["Sức khỏe"])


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


# nnkienn: trả hướng dẫn bài với ảnh và video được duyệt
@router.get("/exercises/{exercise_id}", operation_id="getExercise")
async def exercise_detail(
    exercise_id: str, actor: CurrentActor, service: ExerciseGuidance,
) -> ExerciseDetail:
    return ExerciseDetail.from_catalog(await service.exercise(actor, exercise_id))


# nnkienn: trả kết quả hỏi đáp có nguồn và tránh cache nội dung cá nhân
@router.post("/exercise-questions", operation_id="askExerciseQuestion")
async def ask_exercise_question(
    payload: ExerciseQuestionInput,
    request: Request,
    response: Response,
    actor: CurrentActor,
    service: ExerciseGuidance,
) -> ExerciseAnswer:
    response.headers["Cache-Control"] = "no-store"
    started = perf_counter()
    answer = await service.answer_exercise_question(
        actor, payload.question, payload.exercise_id, request.app.state.exercise_questions,
        request.app.state.auth_limiter.limit_exercise_questions,
    )
    observe("exercise_question", answer.status, perf_counter() - started)
    return answer
