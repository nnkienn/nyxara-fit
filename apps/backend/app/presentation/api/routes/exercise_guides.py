from fastapi import APIRouter
from pydantic import BaseModel

from app.domain.training.catalog import CatalogExercise, ImageCredit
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


# nnkienn: trả hướng dẫn bài với ảnh và video được duyệt
@router.get("/exercises/{exercise_id}", operation_id="getExercise")
async def exercise_detail(
    exercise_id: str, actor: CurrentActor, service: ExerciseGuidance,
) -> ExerciseDetail:
    return ExerciseDetail.from_catalog(await service.exercise(actor, exercise_id))
