from fastapi import APIRouter, Response
from pydantic import BaseModel

from app.domain.training.catalog import CatalogExercise, ImageCredit
from app.domain.training.workout import ExerciseHistory, PersonalRecord
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import ExerciseGuidance, TodayWorkouts, Tracking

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
    personal_record: PersonalRecord | None

    # nnkienn: đóng gói hướng dẫn đã duyệt từ kho
    @classmethod
    def from_catalog(
        cls, entry: CatalogExercise, record: PersonalRecord | None,
    ) -> "ExerciseDetail":
        guide = entry.guide
        return cls(
            id=entry.exercise.id, personal_record=record,
            name_vi=entry.exercise.name_vi,
            steps=guide.steps,
            common_mistake=guide.common_mistake,
            image_url=guide.image_url,
            image_credit=guide.image_credit,
            video_url=guide.video_url if guide.video_verified else None,
        )


# nnkienn: trả hướng dẫn bài với ảnh và video được duyệt
@router.get("/exercises/{exercise_id}", operation_id="getExercise")
async def exercise_detail(
    exercise_id: str, actor: CurrentActor, service: ExerciseGuidance, tracking: Tracking,
    response: Response,
) -> ExerciseDetail:
    response.headers["Cache-Control"] = "no-store"
    entry = await service.exercise(actor, exercise_id)
    return ExerciseDetail.from_catalog(entry, await tracking.personal_record(actor, exercise_id))


# nnkienn: biểu đồ 12 tuần và kỷ lục của người đang xem hướng dẫn
@router.get("/exercises/{exercise_id}/history", operation_id="getExerciseHistory")
async def get_exercise_history(
    exercise_id: str, actor: CurrentActor, service: TodayWorkouts, response: Response,
) -> ExerciseHistory:
    response.headers["Cache-Control"] = "no-store"
    return await service.history(actor, exercise_id)
