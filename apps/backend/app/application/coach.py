import asyncio
import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.application.authorization import authorize
from app.application.exercise_guidance import ExerciseGuidanceService
from app.application.exercise_questions import ExerciseQuestions
from app.application.exercise_retrieval import Passage
from app.application.meals import CatalogPortion, MealService, MealSuggestion
from app.application.prompts.coach import COACH_TOOL_V2
from app.application.today_workout import TodayWorkoutService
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
CoachStatus = Literal["answered", "review", "urgent", "insufficient", "unavailable"]
MAX_COACH_TOOLS = 4
STATUS_PRIORITY: tuple[CoachStatus, ...] = (
    "urgent", "review", "answered", "insufficient", "unavailable",
)
WEIGHT_NUMBER = re.compile(r"(?<![\d.,])\d{2,3}(?:[.,]\d{1,2})?(?![\d.,])")
CLAUSE_SEPARATOR = re.compile(
    r"([;!?\n]+|\.\s+|,\s+|\s+(?:và|rồi|sau đó|and|then)\s+)", re.IGNORECASE,
)
MEAL_COMMAND = re.compile(
    r"^(?:(?:(?:tôi|mình|em)\s+)?(?:đã\s+)?ăn(?:\s+thêm)?\b|ghi bữa(?: ăn)?\b|log meal\b)"
    r"\s*[:,-]?\s*",
    re.IGNORECASE,
)
PAIN_COMMAND = re.compile(
    r"^(?:(?:báo|bao)\s+|(?:(?:tôi|toi|mình|minh|em)\s+)?"
    r"(?:(?:đang|dang|bị|bi)\s+)?)(?:đau|dau)\b",
    re.IGNORECASE,
)


# nnkienn: kiểm danh sách tool và chặn dữ liệu ngoài hợp đồng do model tạo
class CoachSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    tool: CoachTool | Literal["finish"]
    quote: str | None = Field(None, min_length=1, max_length=400)


# nnkienn: chuyển nguyên văn yêu cầu đã phân loại sang công cụ của backend
@dataclass(frozen=True)
class CoachCall:
    tool: CoachTool
    text: str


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


# nnkienn: để client hiển thị từng phần khi một tin nhắn có nhiều yêu cầu
@dataclass(frozen=True)
class CoachToolResult:
    tool: CoachTool
    status: CoachStatus
    message: str


# nnkienn: chat trả chỉ dẫn, nguồn hoặc dữ liệu xem trước xác nhận được bằng API hiện có
@dataclass(frozen=True)
class CoachAnswer:
    status: CoachStatus
    message: str
    sources: tuple[Passage, ...] = ()
    meal: Meal | None = None
    suggestions: tuple[MealSuggestion, ...] = ()
    weight: CoachWeightDraft | None = None
    pain: CoachPainDraft | None = None
    summary: WeeklySummary | None = None
    results: tuple[CoachToolResult, ...] = ()


# nnkienn: câu lệnh rõ ràng vẫn dùng được khi model local gián đoạn
def explicit_tool(text: str) -> CoachTool | None:
    message = " ".join(terms(text))
    if re.match(r"^(?:(?:toi|minh|em) )?(?:da an|an|ghi bua(?: an)?|log meal)\b", message):
        return "meal"
    if re.match(r"^(?:(?:toi|minh|em) )?(?:can (?=nang\b|\d)|ghi can\b|log weight\b)", message):
        return "weight"
    if PAIN_COMMAND.match(text):
        return "pain"
    if re.search(r"\b(tom tat tuan|bao cao tuan|tong ket tuan|weekly summary)\b", message):
        return "week"
    if re.search(r"\b(hom nay|today)\b", message) and re.search(r"\b(tap|workout)\b", message):
        return "today"
    return None


# nnkienn: chia các yêu cầu rõ ràng mà vẫn giữ danh sách món và phần thập phân
def explicit_calls(message: str) -> tuple[list[CoachCall], list[str]]:
    parts = CLAUSE_SEPARATOR.split(message)
    clauses = [parts[0]]
    for separator, part in zip(parts[1::2], parts[2::2], strict=True):
        next_tool = explicit_tool(part.strip())
        continues_meal = explicit_tool(clauses[-1].strip()) == "meal"
        if next_tool or separator[0] in "!?." or (separator[0] in ";\n" and not continues_meal):
            clauses.append(part)
        else:
            clauses[-1] += separator + part
    calls: dict[CoachTool, CoachCall] = {}
    unresolved: list[str] = []
    for clause in clauses:
        text = clause.strip()
        if text:
            tool = explicit_tool(text)
            if tool is None:
                unresolved.append(text)
            elif tool == "meal" and (previous := calls.get("meal")) is not None:
                calls[tool] = CoachCall(tool, previous.text + "; " + MEAL_COMMAND.sub("", text))
            elif tool not in calls:
                calls[tool] = CoachCall(tool, text)
    return list(calls.values()), unresolved


# nnkienn: chọn từng công cụ còn lại từ lời gốc và trạng thái các bước đã chạy
async def next_coach_call(
    message: str, model: LLMClient, completed: dict[CoachTool, CoachAnswer],
) -> CoachCall | None:
    body = json.dumps({
        "message": message,
        "completed": [
            {"tool": tool, "status": result.status} for tool, result in completed.items()
        ],
    }, ensure_ascii=False)
    try:
        async with asyncio.timeout(6):
            for _ in range(2):
                raw = await model.complete_json(COACH_TOOL_V2, body)
                try:
                    selection = CoachSelection.model_validate_json(raw)
                except ValueError:
                    continue
                if selection.tool == "finish":
                    if completed:
                        return None
                    continue
                quote = selection.quote.strip() if selection.quote else ""
                if selection.tool not in completed and quote and quote in message:
                    return CoachCall(selection.tool, quote)
    except (LLMUnavailable, TimeoutError):
        pass
    return None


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
    actor: Actor, message: str, exercise_id: str | None,
    guidance: ExerciseGuidanceService, workouts: TodayWorkoutService, meals: MealService,
    tracking: TrackingService, llm: LLMClient | None, knowledge: ExerciseQuestions | None,
    limit: Callable[[str], Awaitable[None]],
) -> CoachAnswer:
    authorize(actor, "chat", actor.profile_id)
    if has_urgent_signal(message):
        return CoachAnswer("urgent", URGENT_ADVICE)
    if reported_pain(" ".join(terms(message))) == "urgent":
        return CoachAnswer("urgent", URGENT_ADVICE)
    await limit(str(actor.profile_id))
    calls, unresolved = explicit_calls(message) if exercise_id is None else (
        [CoachCall("guide", message)], [],
    )
    completed: dict[CoachTool, CoachAnswer] = {}

    # nnkienn: dùng chung ngữ cảnh phiên cho mỗi công cụ được chọn
    async def run(call: CoachCall) -> None:
        completed[call.tool] = await run_coach_call(
            actor, call, exercise_id, guidance, workouts, meals, tracking, knowledge,
        )

    for call in calls:
        await run(call)
        if len(completed) == MAX_COACH_TOOLS:
            break
    if unresolved and llm is not None:
        while len(completed) < MAX_COACH_TOOLS:
            call = await next_coach_call(message, llm, completed)
            if call is None:
                break
            await run(call)
            if call.tool == "abstain":
                break
    can_guide = "guide" not in completed and len(completed) < MAX_COACH_TOOLS
    if not completed or (unresolved and llm is None and can_guide):
        await run(CoachCall("guide", unresolved[0] if unresolved else message))

    meal = completed.get("meal")
    if meal and meal.suggestions:
        portions = [
            CatalogPortion(item.food_id, item.amount_g) for item in meal.suggestions
            if item.food_id is not None and item.amount_g is not None
        ]
        if len(portions) == len(meal.suggestions):
            meal = completed["meal"] = replace(meal, meal=await meals.draft(actor, portions))

    guide, weight = completed.get("guide"), completed.get("weight")
    pain, week = completed.get("pain"), completed.get("week")
    results = tuple(
        CoachToolResult(tool, answer.status, answer.message) for tool, answer in completed.items()
    )
    return CoachAnswer(
        min((item.status for item in results), key=STATUS_PRIORITY.index),
        "\n\n".join(dict.fromkeys(item.message for item in results)),
        sources=guide.sources if guide else (), meal=meal.meal if meal else None,
        suggestions=meal.suggestions if meal else (), weight=weight.weight if weight else None,
        pain=pain.pain if pain else None, summary=week.summary if week else None, results=results,
    )


# nnkienn: chạy công cụ có quyền theo phiên và chỉ chuẩn bị dữ liệu cho bước xác nhận
async def run_coach_call(
    actor: Actor, call: CoachCall, exercise_id: str | None,
    guidance: ExerciseGuidanceService, workouts: TodayWorkoutService, meals: MealService,
    tracking: TrackingService, knowledge: ExerciseQuestions | None,
) -> CoachAnswer:
    message = call.text
    match call.tool:
        case "today":
            answer = await guidance.today_plan_answer(actor)
            return CoachAnswer(answer.status, answer.message)
        case "week":
            summary = await tracking.weekly_summary(actor, actor.profile_id, None)
            return CoachAnswer("answered", summary.message, summary=summary)
        case "meal":
            text = MEAL_COMMAND.sub("", message)
            if not text:
                return CoachAnswer("insufficient", "Hãy nhập tên món và lượng bạn đã ăn.")
            choices = await meals.recognize_text(actor, text)
            if not all(item.food_id and item.amount_g is not None for item in choices):
                return CoachAnswer("review", "Hãy chọn lại món hoặc nhập thêm lượng đã ăn.",
                                   suggestions=choices)
            return CoachAnswer("review", "Kiểm tra món và khẩu phần rồi xác nhận để lưu.",
                               suggestions=choices)
        case "weight":
            matches = WEIGHT_NUMBER.findall(message)
            weight = Decimal(matches[0].replace(",", ".")) if len(matches) == 1 else Decimal(0)
            if not 30 <= weight <= 250:
                return CoachAnswer("insufficient", "Hãy nhập một số cân, ví dụ 77,4 kg.")
            reading, previous = await tracking.preview_weight(actor, float(weight))
            return CoachAnswer("review", "Hãy xác nhận số cân trước khi lưu.",
                               weight=CoachWeightDraft(reading, previous))
        case "pain":
            pain = reported_pain(" ".join(terms(message)))
            if pain is None:
                return CoachAnswer("insufficient", "Bạn đang đau ở đầu gối, lưng hay vai?")
            workout = await workouts.today_workout(actor)
            if workout.plan_id is None or workout.exercise is None:
                return CoachAnswer("insufficient", "Hãy mở bài đang tập để ghi báo đau.")
            draft = CoachPainDraft(
                workout.plan_id, workout.day, workout.revision, workout.exercise.exercise_id, pain,
            )
            return CoachAnswer("review", "Hãy xác nhận vùng đau của bài đang tập.", pain=draft)
        case "abstain":
            return CoachAnswer("insufficient", "Mình có thể hỗ trợ tập luyện và ghi nhật ký Fit.")
        case "guide":
            answer = await guidance.answer_exercise_question(
                actor, message, exercise_id, knowledge, None,
            )
            return CoachAnswer(answer.status, answer.message, sources=answer.sources)
