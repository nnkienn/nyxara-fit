from collections.abc import Awaitable, Callable
from functools import partial

from app.application.ai_preferences import AIBackup
from app.application.authorization import authorize
from app.application.exercise_agent import select_exercise_tool
from app.application.exercise_questions import ExerciseAnswer, ExerciseQuestions
from app.application.training_plan import TrainingPlanService
from app.domain.auth import Actor
from app.domain.catalog import CatalogExercise
from app.domain.errors import NotFound
from app.domain.ports.health import HealthStore
from app.domain.safety import URGENT_ADVICE, has_urgent_signal


# nnkienn: trả chi tiết bài và điều phối hỏi đáp theo quyền của phiên
class ExerciseGuidanceService:
    # nnkienn: dùng kho hướng dẫn, lộ trình hiện hành và lựa chọn AI dự phòng
    def __init__(
        self, store: HealthStore, plans: TrainingPlanService, ai_backup: AIBackup | None = None,
    ) -> None:
        self.store = store
        self.plans = plans
        self.ai_backup = ai_backup

    # nnkienn: lấy chi tiết bài từ cùng kho dùng để lên lộ trình
    async def exercise(self, actor: Actor, exercise_id: str) -> CatalogExercise:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: trả lịch hôm nay từ lộ trình lưu sẵn cho cả chat và hỏi đáp
    async def today_plan_answer(self, actor: Actor) -> ExerciseAnswer:
        plan = await self.plans.current_plan(actor, actor.profile_id)
        session = plan.today_session if plan else None
        names = ", ".join(item.name_vi for item in session.items if item.name_vi) \
            if session else ""
        if not names:
            return ExerciseAnswer("answered", "Hôm nay bạn chưa có bài tập trong lộ trình.")
        return ExerciseAnswer("answered", f"Buổi tập hôm nay gồm {names}.")

    # nnkienn: kiểm quyền và dấu hiệu khẩn cấp trước khi cấp lượt hỏi Ollama
    async def answer_exercise_question(
        self,
        actor: Actor,
        question: str,
        exercise_id: str | None,
        knowledge: ExerciseQuestions | None,
        limit: Callable[[str], Awaitable[None]] | None,
    ) -> ExerciseAnswer:
        authorize(actor, "chat", actor.profile_id)
        if has_urgent_signal(question):
            return ExerciseAnswer("urgent", URGENT_ADVICE)
        if knowledge is None:
            return ExerciseAnswer("unavailable", "Hỏi đáp bài tập tạm thời chưa khả dụng.")
        if limit is not None:
            await limit(str(actor.profile_id))
        tool = (await select_exercise_tool(knowledge.router, question, exercise_id)
                if knowledge.router is not None else "lookup_guide")
        if tool == "abstain":
            return ExerciseAnswer(
                "insufficient", "Mình có thể trả lời về bài tập hoặc buổi hôm nay."
            )
        if tool == "today_plan":
            return await self.today_plan_answer(actor)
        async with self.store.transaction():
            catalog = await self.store.catalog()
        if exercise_id and not any(entry.exercise.id == exercise_id for entry in catalog):
            raise NotFound("Không tìm thấy bài tập.")
        return await knowledge.answer(
            question, catalog, exercise_id, compare=tool == "compare_guides",
            backup=partial(self.ai_backup.backup_for, actor, actor.profile_id)
            if self.ai_backup else None,
        )
