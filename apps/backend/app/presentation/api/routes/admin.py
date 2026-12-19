from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, Field, StrictBool

from app.application.auth.authorization import authorize
from app.domain.nutrition.estimates import DishCandidate, PhotoQuality
from app.domain.nutrition.meals import MissingDish
from app.domain.text import terms
from app.domain.tracking import ProductMetrics
from app.domain.training.catalog import CatalogExercise
from app.infrastructure.adapters.llm.metrics import AIMetric, dashboard, prometheus_text
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import Meals, Tracking, VideoReviews

router = APIRouter(prefix="/admin", tags=["Quản trị"])


# nnkienn: cho phép admin đã xác thực hai bước xem thống kê AI tổng hợp
@router.get("/ai-metrics", include_in_schema=False)
async def ai_metrics(actor: CurrentActor, request: Request) -> Response:
    authorize(actor, "admin_content", actor.profile_id)
    async with request.app.state.session_factory() as db:
        content = await prometheus_text(db)
    return Response(
        content,
        media_type="text/plain; version=0.0.4",
        headers={"Cache-Control": "no-store"},
    )


# nnkienn: báo cáo chi phí AI bảy ngày chỉ dành cho quản trị đã qua hai bước
@router.get("/ai-usage", operation_id="getAIUsage")
async def ai_usage(actor: CurrentActor, request: Request, response: Response) -> list[AIMetric]:
    authorize(actor, "admin_content", actor.profile_id)
    response.headers["Cache-Control"] = "no-store"
    async with request.app.state.session_factory() as db:
        return await dashboard(db, request.app.state.settings)


# nnkienn: chỉ trả danh mục biên tập kèm trạng thái duyệt từ backend
class VideoReview(BaseModel):
    id: str
    name_vi: str
    video_url: str | None
    approved: bool
    status: Literal["published", "pending", "missing"] = "missing"

    # nnkienn: trả liên kết đang chờ duyệt cho quản trị viên
    @classmethod
    def from_catalog(cls, entry: CatalogExercise) -> "VideoReview":
        approved = entry.guide.video_verified
        url = entry.guide.video_url
        state: Literal["published", "pending", "missing"] = (
            "published" if approved else "pending" if url else "missing"
        )
        return cls(
            id=entry.exercise.id,
            name_vi=entry.exercise.name_vi,
            video_url=url,
            approved=approved,
            status=state,
        )


# nnkienn: giới hạn dữ liệu gửi từ biểu mẫu duyệt video
class VideoReviewInput(BaseModel):
    video_url: Annotated[str, Field(max_length=2048)]
    approved: StrictBool


# nnkienn: lấy hàng đợi duyệt sau kiểm quyền ở use case, hỗ trợ lọc tên trên máy chủ
@router.get("/videos", operation_id="listVideoReviews")
async def list_videos(
    response: Response, actor: CurrentActor, service: VideoReviews,
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> list[VideoReview]:
    response.headers["Cache-Control"] = "no-store"
    items = [VideoReview.from_catalog(entry) for entry in await service.review_catalog(actor)]
    if q and (needle := terms(q)):
        items = [
            item for item in items
            if all(any(token in word for word in terms(item.name_vi)) for token in needle)
        ]
    return items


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



# nnkienn: lệnh duyệt công thức phải là lựa chọn rõ ràng của người quản trị
class DishReviewInput(BaseModel):
    approved: StrictBool


# nnkienn: xếp món ngoài kho theo số hồ sơ độc lập rồi số lượt xác nhận
@router.get("/missing-dishes", operation_id="listMissingDishes")
async def list_missing_dishes(
    response: Response, actor: CurrentActor, service: Meals,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> tuple[MissingDish, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.missing_dishes(actor, limit)


# nnkienn: xem công thức chờ đủ lượt, chỉ trả số liệu tổng hợp
@router.get("/dish-candidates", operation_id="listDishCandidates")
async def list_dish_candidates(
    response: Response, actor: CurrentActor, service: Meals,
) -> tuple[DishCandidate, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.dish_candidates(actor)


# nnkienn: chấp nhận hoặc từ chối món chờ duyệt
@router.put("/dish-candidates/{key}", operation_id="reviewDishCandidate")
async def review_dish_candidate(
    key: UUID, payload: DishReviewInput, response: Response, actor: CurrentActor, service: Meals,
) -> DishCandidate:
    response.headers["Cache-Control"] = "no-store"
    return await service.review_dish(actor, key, payload.approved)


# nnkienn: thống kê tỉ lệ đổi món ảnh theo lượt ghi trong bảy ngày
@router.get("/dish-photo-quality", operation_id="getDishPhotoQuality")
async def dish_photo_quality(
    response: Response, actor: CurrentActor, service: Meals,
) -> PhotoQuality:
    response.headers["Cache-Control"] = "no-store"
    return await service.photo_quality(actor)


# nnkienn: không lưu cache số liệu quản trị
@router.get("/metrics", operation_id="getProductMetrics")
async def product_metrics(
    response: Response, actor: CurrentActor, service: Tracking,
) -> ProductMetrics:
    response.headers["Cache-Control"] = "no-store"
    return await service.product_metrics(actor)
