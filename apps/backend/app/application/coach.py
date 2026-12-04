import asyncio
import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.application.authorization import authorize
from app.application.exercise_questions import ExerciseQuestions
from app.application.exercise_retrieval import Passage
from app.application.health import HealthService
from app.application.meals import CatalogPortion, MealService, MealSuggestion
from app.application.prompts.coach import COACH_TOOL_V1
from app.application.tracking import TrackingService
from app.application.weekly_summary import WeeklySummary
from app.domain.auth import Actor
from app.domain.calories import WeighIn
from app.domain.meals import Meal
from app.domain.ports.llm import LLMClient, LLMUnavailable
from app.domain.safety import URGENT_ADVICE, has_urgent_signal
from app.domain.text import terms
from app.domain.workout import Pain

CoachTool = Literal["today", "guide", "pain", "meal", "weight", "week", "abstain"]
WEIGHT_NUMBER = re.compile(r"(?<![\d.,])\d{2,3}(?:[.,]\d{1,2})?(?![\d.,])")


# nnkienn: kiểm danh sách tool và chặn dữ liệu ngoài hợp đồng do model tạo
class CoachSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    tool: CoachTool


# nnkienn: đề xuất đau gắn với bài, buổi và revision để người dùng xác nhận
@dataclass(frozen=True)
class CoachPainDraft:
    plan_id: UUID
    day: date
    revision: int
    exercise_id: str
    pain: Pain


# nnkienn: số cân xem trước và mốc bắt buộc nếu chênh hơn giới hạn
@dataclass(frozen=True)
class CoachWeightDraft:
    reading: WeighIn
    confirmed_previous: WeighIn | None


# nnkienn: chat trả chỉ dẫn, nguồn hoặc dữ liệu xem trước xác nhận được bằng API hiện có
@dataclass(frozen=True)
class CoachAnswer:
    status: Literal["answered", "review", "urgent", "insufficient", "unavailable"]
    message: str
    sources: tuple[Passage, ...] = ()
    meal: Meal | None = None
    suggestions: tuple[MealSuggestion, ...] = ()
    weight: CoachWeightDraft | None = None
    pain: CoachPainDraft | None = None
    summary: WeeklySummary | None = None


# nnkienn: câu lệnh rõ ràng vẫn dùng được khi model local gián đoạn
def explicit_tool(message: str) -> CoachTool:
    if re.match(r"^(?:(?:toi|minh|em) )?(?:da an|an|ghi bua(?: an)?|log meal)\b", message):
        return "meal"
    if re.match(r"^(?:(?:toi|minh|em) )?(?:can (?=nang\b|\d)|ghi can\b|log weight\b)", message):
        return "weight"
    if re.search(r"\b(tom tat tuan|bao cao tuan|tong ket tuan|weekly summary)\b", message):
        return "week"
    if re.search(r"\b(hom nay|today)\b", message) and re.search(r"\b(tap|workout)\b", message):
        return "today"
    if re.match(r"^(?:bao dau|(?:(?:toi|minh|em) )?(?:dang |bi )?dau)\b", message):
        return "pain"
    return "guide"


# nnkienn: thử phân loại câu chưa rõ hai lần và chỉ gửi văn bản gốc tới AI nội bộ
async def coach_tool(message: str, normalized: str, model: LLMClient | None) -> CoachTool:
    intent = explicit_tool(normalized)
    if intent != "guide" or model is None:
        return intent
    body = json.dumps({"message": message}, ensure_ascii=False)
    try:
        async with asyncio.timeout(6):
            for _ in range(2):
                raw = await model.complete_json(COACH_TOOL_V1, body)
                try:
                    return CoachSelection.model_validate_json(raw).tool
                except ValueError:
                    continue
    except (LLMUnavailable, TimeoutError):
        pass
    return "guide"


# nnkienn: chỉ xác nhận được vùng đau hoặc mức nghiêm trọng có trong tin nhắn
def reported_pain(message: str) -> Pain | None:
    if re.search(r"\b(dau rat nhieu|dau du doi|dau nghiem trong|severe pain)\b", message):
        return "urgent"
    if re.search(r"\b(dau keo dai|dau khong giam|van dau)\b", message):
        return "ongoing"
    joints: tuple[tuple[str, Pain], ...] = (("goi", "knee"), ("vai", "shoulder"), ("lung", "back"))
    matched = [joint for name, joint in joints if re.search(rf"\b{name}\b", message)]
    return matched[0] if len(matched) == 1 else None


# nnkienn: chặn tín hiệu khẩn cấp trước AI, lấy hồ sơ từ phiên và giữ xác nhận người dùng
async def coach_answer(
    actor: Actor, message: str, exercise_id: str | None, health: HealthService,
    meals: MealService, tracking: TrackingService, knowledge: ExerciseQuestions | None,
    limit: Callable[[str], Awaitable[None]],
) -> CoachAnswer:
    authorize(actor, "chat", actor.profile_id)
    if has_urgent_signal(message):
        return CoachAnswer("urgent", URGENT_ADVICE)
    normalized = " ".join(terms(message))
    pain = reported_pain(normalized)
    if pain == "urgent":
        return CoachAnswer("urgent", URGENT_ADVICE)
    await limit(str(actor.profile_id))
    tool = await coach_tool(message, normalized, health.llm) if exercise_id is None else "guide"
    match tool:
        case "today":
            answer = await health.today_plan_answer(actor)
            return CoachAnswer(answer.status, answer.message)
        case "week":
            summary = await tracking.weekly_summary(
                actor, actor.profile_id, None, health.llm,
                lambda: health.backup_for(actor, actor.profile_id),
            )
            return CoachAnswer("answered", summary.message, summary=summary)
        case "meal":
            text = re.sub(r"^(?:ghi bữa(?: ăn)?|log meal)\s*[:,-]?\s*", "", message,
                          flags=re.IGNORECASE)
            if not text:
                return CoachAnswer("insufficient", "Hãy nhập tên món và lượng bạn đã ăn.")
            choices = await meals.recognize_text(actor, text)
            if not all(item.food_id and item.amount_g is not None for item in choices):
                return CoachAnswer("review", "Hãy chọn lại món hoặc nhập thêm lượng đã ăn.",
                                   suggestions=choices)
            draft = await meals.draft(actor, [CatalogPortion(item.food_id, item.amount_g)
                                              for item in choices], None)
            return CoachAnswer("review", "Kiểm tra món và khẩu phần rồi xác nhận để lưu.",
                               meal=draft, suggestions=choices)
        case "weight":
            matches = WEIGHT_NUMBER.findall(message)
            weight = Decimal(matches[0].replace(",", ".")) if len(matches) == 1 else Decimal(0)
            if not 30 <= weight <= 250:
                return CoachAnswer("insufficient", "Hãy nhập một số cân, ví dụ 77,4 kg.")
            reading, previous = await tracking.preview_weight(actor, float(weight))
            return CoachAnswer("review", "Hãy xác nhận số cân trước khi lưu.",
                               weight=CoachWeightDraft(reading, previous))
        case "pain":
            if pain is None:
                return CoachAnswer("insufficient", "Bạn đang đau ở đầu gối, lưng hay vai?")
            workout = await health.today_workout(actor)
            if workout.plan_id is None or workout.exercise is None:
                return CoachAnswer("insufficient", "Hãy mở bài đang tập để ghi báo đau.")
            draft = CoachPainDraft(
                workout.plan_id, workout.day, workout.revision, workout.exercise.exercise_id, pain,
            )
            return CoachAnswer("review", "Hãy xác nhận vùng đau của bài đang tập.", pain=draft)
        case "abstain":
            return CoachAnswer("insufficient", "Mình có thể hỗ trợ tập luyện và ghi nhật ký Fit.")
        case "guide":
            answer = await health.answer_exercise_question(
                actor, message, exercise_id, knowledge, None,
            )
            return CoachAnswer(answer.status, answer.message, sources=answer.sources)
