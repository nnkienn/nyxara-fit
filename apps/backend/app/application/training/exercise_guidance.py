from app.application.auth.authorization import authorize
from app.application.training.exercise_graph import related_passages
from app.application.training.exercise_retrieval import ExerciseRetriever, Passage, guide_passages
from app.application.training.training_plan import TrainingPlanService
from app.domain.auth.accounts import Actor
from app.domain.errors import NotFound
from app.domain.ports.health import HealthStore
from app.domain.training.catalog import CatalogExercise


# nnkienn: trả chi tiết bài, lịch hôm nay và nguồn hướng dẫn theo quyền của phiên
class ExerciseGuidanceService:
    # nnkienn: dùng kho hướng dẫn và lộ trình hiện hành
    def __init__(self, store: HealthStore, plans: TrainingPlanService) -> None:
        self.store = store
        self.plans = plans

    # nnkienn: lấy chi tiết bài từ cùng kho dùng để lên lộ trình
    async def exercise(self, actor: Actor, exercise_id: str) -> CatalogExercise:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: câu lịch hôm nay lấy từ lộ trình lưu sẵn, dùng cho chat và bối cảnh agent
    async def today_plan_answer(self, actor: Actor) -> str:
        plan = await self.plans.current_plan(actor, actor.profile_id)
        session = plan.today_session if plan else None
        if session and session.status == "skipped":
            return "Hôm nay mình đã để lịch nghỉ cho bạn rồi. Hẹn bạn ở buổi kế tiếp nha."
        names = ", ".join(item.name_vi for item in session.items if item.name_vi) \
            if session else ""
        if not names:
            return ("Hôm nay tới lượt mình nghỉ theo lịch rồi nha." if plan
                    else "Mình chưa thấy buổi nào hôm nay. Bạn mở Tập luyện để xem thêm nhé.")
        return f"Mình xem lịch rồi nè. Hôm nay có {names}. Bạn mở buổi tập khi sẵn sàng nhé."

    # nnkienn: tìm lai BM25 + vector (RRF, rerank nếu có) trong kho hướng dẫn; khi so sánh thì
    # thêm đoạn của bài cùng nhóm chuyển động/dụng cụ (đồ thị bài liên quan)
    async def guide_sources(
        self, actor: Actor, retriever: ExerciseRetriever, question: str,
        exercise_id: str | None, compare: bool = False,
    ) -> tuple[Passage, ...]:
        authorize(actor, "chat", actor.profile_id)
        async with self.store.transaction():
            catalog = await self.store.catalog()
        if exercise_id and not any(entry.exercise.id == exercise_id for entry in catalog):
            raise NotFound("Không tìm thấy bài tập.")
        passages = guide_passages(catalog)
        found = await retriever.search(question, passages, exercise_id)
        top = found[:2 if exercise_id else 3]
        if compare and not exercise_id:
            top = list({p.id: p for p in (*top, *related_passages(catalog, passages, top[:2])[:2])}
                       .values())
        return tuple(top)
