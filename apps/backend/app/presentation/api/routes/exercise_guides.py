from fastapi import APIRouter, Response
from pydantic import BaseModel

from app.domain.training.catalog import CatalogExercise, ExerciseGroup, ImageCredit
from app.domain.training.exercises import Pattern
from app.domain.training.workout import ExerciseHistory, PersonalRecord
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import ExerciseGuidance, TodayWorkouts, Tracking

router = APIRouter(tags=["Sức khỏe"])


# nnkienn: chỉ đưa liên kết video đã duyệt vào hợp đồng hiển thị, kèm bản tiếng Anh từ kho
class ExerciseDetail(BaseModel):
    id: str
    name_vi: str
    name_en: str | None = None
    steps: tuple[str, ...]
    steps_en: tuple[str, ...] = ()
    common_mistake: str
    common_mistake_en: str | None = None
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
            name_en=entry.exercise.name_en,
            steps=guide.steps,
            steps_en=guide.steps_en,
            common_mistake=guide.common_mistake,
            common_mistake_en=guide.common_mistake_en,
            image_url=guide.image_url,
            image_credit=guide.image_credit,
            video_url=guide.video_url if guide.video_verified else None,
        )


# nnkienn: mục tóm tắt cho trang duyệt kho bài tập theo nhóm cơ và dụng cụ
class ExerciseCatalogItem(BaseModel):
    id: str
    name_vi: str
    name_en: str | None = None
    group: ExerciseGroup
    pattern: Pattern
    equipment: tuple[str, ...]
    level: int
    settings: tuple[str, ...]
    timed: bool
    image_url: str

    @classmethod
    def from_catalog(cls, entry: CatalogExercise) -> "ExerciseCatalogItem":
        ex = entry.exercise
        return cls(
            id=ex.id,
            name_vi=ex.name_vi,
            name_en=ex.name_en,
            group=entry.group,
            pattern=ex.pattern,
            equipment=tuple(sorted(ex.equipment)),
            level=ex.level,
            settings=tuple(sorted(ex.settings)),
            timed=entry.timed,
            image_url=entry.guide.image_url,
        )


# nnkienn: liệt kê toàn bộ kho bài tập đã duyệt để duyệt, lọc và thêm vào buổi tập
@router.get("/exercises", operation_id="listExercises")
async def list_exercises(
    actor: CurrentActor, service: ExerciseGuidance, response: Response,
) -> list[ExerciseCatalogItem]:
    response.headers["Cache-Control"] = "no-store"
    return [ExerciseCatalogItem.from_catalog(entry) for entry in await service.catalog(actor)]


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
