import re
from dataclasses import dataclass
from typing import Literal

from app.application.auth.authorization import authorize
from app.application.training.exercise_graph import related_passages
from app.application.training.exercise_retrieval import (
    ACCEPT_FROM,
    REJECT_BELOW,
    ExerciseRetriever,
    Passage,
    guide_passages,
    section_names,
)
from app.application.training.training_plan import TrainingPlanService
from app.domain.auth.accounts import Actor
from app.domain.errors import NotFound
from app.domain.health.safety import has_urgent_signal
from app.domain.ports.health import HealthStore
from app.domain.text import terms
from app.domain.training.catalog import CatalogExercise


# nnkienn: trả chi tiết bài, lịch hôm nay và nguồn hướng dẫn theo quyền của phiên
class ExerciseGuidanceService:
    # nnkienn: dùng kho hướng dẫn và lộ trình hiện hành
    def __init__(self, store: HealthStore, plans: TrainingPlanService) -> None:
        self.store = store
        self.plans = plans

    # nnkienn: lấy danh sách toàn bộ kho bài tập để người dùng duyệt và lọc
    async def catalog(self, actor: Actor) -> list[CatalogExercise]:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            return await self.store.catalog()

    # nnkienn: lấy chi tiết bài từ cùng kho dùng để lên lộ trình
    async def exercise(self, actor: Actor, exercise_id: str) -> CatalogExercise:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: câu lịch hôm nay ngắn, ấm theo trạng thái buổi tập và đúng ngôn ngữ đang xem
    async def today_plan_answer(self, actor: Actor, locale: Literal["vi", "en"] = "vi") -> str:
        plan = await self.plans.current_plan(actor, actor.profile_id)
        session = plan.today_session if plan else None
        if session and session.status == "skipped":
            if locale == "en":
                return "Today is set as a rest day. Take it easy and see you next session."
            return "Hôm nay bạn chọn nghỉ rồi. Cứ nghỉ ngơi cho lại sức, hẹn bạn buổi tới nha."
        if session and session.status == "completed":
            if locale == "en":
                return "You already finished today's workout. Enjoy your recovery time."
            return "Hôm nay bạn tập xong buổi rồi. Nghỉ ngơi cho hồi sức nha."
        if locale == "en":
            names = ", ".join(
                (item.name_en or item.name_vi)
                for item in session.items
                if item.name_en or item.name_vi
            ) if session else ""
            if not names:
                return (
                    "Today is a scheduled rest day. Give your body a breather."
                    if plan
                    else "I don't see a workout scheduled today. Want to open Training to check?"
                )
            return f"Today you have {names}. Ready to open your workout when you have time?"
        names = ", ".join(item.name_vi for item in session.items if item.name_vi) \
            if session else ""
        if not names:
            return (
                "Hôm nay là ngày nghỉ theo lịch của bạn. Cứ thả lỏng cơ thể nhé."
                if plan
                else "Mình chưa thấy buổi tập nào hôm nay. Bạn mở Tập luyện xem thử nhé?"
            )
        return f"Hôm nay bạn có {names}. Khi nào rảnh mình bắt đầu nhé?"

    # nnkienn: chỉ tra kho đã duyệt sau khi kiểm quyền và mã bài đang mở
    async def guide_sources(
        self, actor: Actor, retriever: ExerciseRetriever, question: str,
        exercise_id: str | None, compare: bool = False, locale: Literal["vi", "en"] = "vi",
    ) -> "GuideContext":
        authorize(actor, "chat", actor.profile_id)
        async with self.store.transaction():
            catalog = await self.store.catalog()
        if exercise_id and not any(entry.exercise.id == exercise_id for entry in catalog):
            raise NotFound("Không tìm thấy bài tập.")
        return await retrieve_guide(retriever, catalog, question, exercise_id, compare, locale)


# nnkienn: phân biệt đoạn đã chấm với nguồn chỉ đủ cho lời mẫu
@dataclass(frozen=True)
class GuideContext:
    sources: tuple[Passage, ...] = ()
    ranked: bool = False


# nnkienn: nhận tên bài tiếng Việt hoặc mã tiếng Anh, bỏ giới từ khi nói tắt
def named_exercises(question: str, passages: tuple[Passage, ...]) -> set[str]:
    skip = {"vao", "tren", "voi", "khi"}
    words = set(terms(question))
    return {
        p.exercise_id for p in passages
        if (set(terms(p.title)) - skip <= words or set(terms(p.exercise_id)) <= words)
    }


# nnkienn: khi thiếu reranker chỉ nhận câu hỏi đúng bài và đúng nội dung mục
def matches_section(question: str, passage: Passage) -> bool:
    words = set(terms(question))
    generic = set(terms(
        "mình bạn giúp cho hỏi về bài này tập cách tư thế kỹ thuật hướng dẫn động tác làm "
        "như nào ra sao cần gì có là thường gặp lỗi tránh sai chỗ khi và so sánh khác nhau giữa "
        "how do i the exercise what is form for a vs and compare common mistakes mistake avoid"
    ))
    subject = set(terms(f"{passage.title} {passage.exercise_id}"))
    detail = words - generic - subject
    return bool(words & (subject | {"tap", "loi", "lam", "tranh", "sai", "cach"}) or detail) \
        and detail <= set(terms(passage.text))


# nnkienn: chấm đúng mục, chỉ sửa truy vấn trung gian một lần, không đổi bài đã xác định
async def retrieve_guide(
    retriever: ExerciseRetriever, catalog: list[CatalogExercise], question: str,
    exercise_id: str | None = None, compare: bool = False, locale: Literal["vi", "en"] = "vi",
) -> GuideContext:
    if has_urgent_signal(question):
        return GuideContext()
    passages = guide_passages(catalog, locale)
    labels = section_names(locale)
    normalized = " ".join(terms(question))
    compare = compare or bool(re.search(r"\b(so sanh|khac nhau|vs|compare)\b", normalized))
    parts = re.split(r"\s+(?:và|va|vs|and)\s+", question, flags=re.I)
    if compare and len(parts) == 1:
        parts = re.split(r"\s+(?:với|voi|hay|khác)\s+", question, maxsplit=1, flags=re.I)
    mistake = r"\b(loi|sai|tranh|mistakes?)\b"
    if not compare and len(parts) > 1:
        names = named_exercises(question, passages)
        if len(names) <= 1 and not re.search(mistake, normalized):
            parts = [question]
        elif len(names) == 1 and not exercise_id:
            # “Cách tập và lỗi khi chống đẩy tường” có tên bài ở vế sau.
            exercise_id = next(iter(names))
    if len(parts) > 2 or (compare and exercise_id):
        return GuideContext()
    chosen: list[Passage] = []
    ranked = True
    for part in parts:
        intent = " ".join(terms(part))
        section = "mistake" if re.search(mistake, intent) else "steps"
        named = named_exercises(part, passages)
        if len(named) > 1 or (exercise_id and named and exercise_id not in named):
            return GuideContext()
        scope = exercise_id or next(iter(named), None)
        if chosen and not compare and not scope:
            scope = chosen[0].exercise_id
        target = next((p for p in passages if p.exercise_id == scope and p.section == section),
                      None)
        if scope and not target:
            return GuideContext()
        exact = target is not None and matches_section(part, target)
        query = part
        if exact and (part.isascii() or len(parts) > 1):
            query = f"{labels[section]} {target.title}"
        for turn in range(2):
            hits = await retriever.search(query, passages, scope)
            hit = next(((p, score) for p, score in hits if p.section == section), None)
            if hit is None:
                return GuideContext()
            source, score = hit
            if score is None:
                if turn or not exact:
                    return GuideContext()
                ranked = False
                break
            if score >= ACCEPT_FROM:
                break
            if score < REJECT_BELOW or turn:
                return GuideContext()
            # Chỉ truy xuất lại vế chưa chắc. Giữ chi tiết câu hỏi khi chưa khớp mục.
            subject = target.title if exact else part
            query = f"{subject} · {labels[section]}"[:400]
        if source in chosen:
            return GuideContext()
        chosen.append(source)
    if compare and len(chosen) == 1 and "thay the" in normalized:
        neighbors = related_passages(catalog, passages, chosen)
        hits = await retriever.search(question, tuple(neighbors), None)
        chosen.extend([p for p, score in hits if p.section == section
                       and score is not None and score >= ACCEPT_FROM][:1])
    if compare and len({p.exercise_id for p in chosen}) < 2:
        return GuideContext()
    return GuideContext(tuple(chosen), ranked)
