from datetime import UTC, datetime
from urllib.parse import urlsplit

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Actor
from app.domain.errors import InvalidVideoURL, NotFound
from app.domain.ports.health import HealthStore
from app.domain.ports.privacy import AdminAuditWriter
from app.domain.training.catalog import CatalogExercise


# nnkienn: quản lý duyệt video trong kho bài tập và ghi nhật ký thao tác admin
class VideoReviewService:
    # nnkienn: dùng kho bài tập và cổng nhật ký bắt buộc chung phiên Postgres
    def __init__(self, store: HealthStore, audit: AdminAuditWriter) -> None:
        self.store = store
        self.audit = audit

    # nnkienn: chỉ quản trị nội dung đã xác thực hai bước mới xem liên kết chưa duyệt
    async def review_catalog(self, actor: Actor) -> list[CatalogExercise]:
        authorize(actor, "admin_content", actor.profile_id)
        async with self.store.transaction():
            return await self.store.catalog()

    # nnkienn: duyệt hoặc gỡ hiển thị liên kết và ghi nhật ký admin trong cùng transaction
    async def review_video(
        self, actor: Actor, exercise_id: str, url: str, approved: bool
    ) -> CatalogExercise:
        authorize(actor, "admin_content", actor.profile_id)
        assert actor.role != "user"
        if url:
            try:
                parts = urlsplit(url)
                valid = (
                    parts.scheme == "https"
                    and bool(parts.hostname)
                    and not parts.username
                    and not parts.password
                    and not any(char.isspace() or ord(char) < 32 or char == "\\" for char in url)
                )
            except ValueError:
                valid = False
            if not valid:
                raise InvalidVideoURL("Hãy nhập liên kết HTTPS hợp lệ.")
        elif approved:
            raise InvalidVideoURL("Cần có liên kết video để duyệt.")
        async with self.store.transaction():
            if not await self.store.save_video_review(exercise_id, url or None, approved):
                raise NotFound("Không tìm thấy bài tập.")
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            await self.audit.record_audit(
                actor.user_id,
                actor.role,
                "review_video",
                "exercise_video",
                exercise_id,
                datetime.now(UTC),
            )
            return entry
