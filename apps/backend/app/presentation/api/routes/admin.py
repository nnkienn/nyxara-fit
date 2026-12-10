from typing import Annotated

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field, StrictBool

from app.application.auth.authorization import authorize
from app.domain.training.catalog import CatalogExercise
from app.infrastructure.adapters.llm.metrics import prometheus_text
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import VideoReviews

router = APIRouter(prefix="/admin", tags=["Quản trị"])


# nnkienn: cho phép admin đã xác thực hai bước xem thống kê AI tổng hợp
@router.get("/ai-metrics", include_in_schema=False)
async def ai_metrics(actor: CurrentActor) -> Response:
    authorize(actor, "admin", actor.profile_id)
    return Response(
        prometheus_text(),
        media_type="text/plain; version=0.0.4",
        headers={"Cache-Control": "no-store"},
    )


# nnkienn: chỉ trả danh mục biên tập, không đưa dữ liệu sức khỏe vào trang quản trị
class VideoReview(BaseModel):
    id: str
    name_vi: str
    video_url: str | None
    approved: bool

    # nnkienn: trả liên kết đang chờ duyệt cho quản trị viên
    @classmethod
    def from_catalog(cls, entry: CatalogExercise) -> "VideoReview":
        return cls(
            id=entry.exercise.id,
            name_vi=entry.exercise.name_vi,
            video_url=entry.guide.video_url,
            approved=entry.guide.video_verified,
        )


# nnkienn: giới hạn dữ liệu gửi từ biểu mẫu duyệt video
class VideoReviewInput(BaseModel):
    video_url: Annotated[str, Field(max_length=2048)]
    approved: StrictBool


# nnkienn: lấy hàng đợi duyệt sau kiểm quyền ở use case
@router.get("/videos", operation_id="listVideoReviews")
async def list_videos(
    response: Response, actor: CurrentActor, service: VideoReviews
) -> list[VideoReview]:
    response.headers["Cache-Control"] = "no-store"
    return [VideoReview.from_catalog(entry) for entry in await service.review_catalog(actor)]


# nnkienn: lưu kết quả duyệt vào kho video của bài tập
@router.put("/videos/{exercise_id}", operation_id="updateVideoReview")
async def update_video(
    exercise_id: str,
    payload: VideoReviewInput,
    response: Response,
    actor: CurrentActor,
    service: VideoReviews,
) -> VideoReview:
    response.headers["Cache-Control"] = "no-store"
    entry = await service.review_video(
        actor, exercise_id, payload.video_url.strip(), payload.approved
    )
    return VideoReview.from_catalog(entry)
