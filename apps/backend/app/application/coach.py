import asyncio
import json
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.application.auth.authorization import authorize
from app.application.health.ai_preferences import AIBackup
from app.application.nutrition.meals import (
    MealMentions,
    MealService,
    MealSuggestion,
    grounded,
    parse_number,
)
from app.application.nutrition.meals import stated_meal_type as meal_type_in
from app.application.prompts.coach import COACH_AGENT_V2, COACH_RETRY_V1, COACH_TOOLS_V1
from app.application.tracking.logs import TrackingService
from app.application.tracking.weekly_summary import WeeklySummary
from app.application.training.exercise_guidance import ExerciseGuidanceService
from app.application.training.exercise_retrieval import ExerciseRetriever, Passage
from app.application.training.today_workout import TodayWorkoutService
from app.domain.auth.accounts import Actor
from app.domain.health.safety import URGENT_ADVICE, has_urgent_signal
from app.domain.nutrition.calories import WeighIn
from app.domain.nutrition.meals import Meal
from app.domain.ports.llm import LLMUnavailable, ToolLLM, ToolRequest
from app.domain.text import terms
from app.domain.tracking import WATER_GLASS_ML, WaterEntry
from app.domain.training.workout import Pain

CoachTool = Literal[
    "today", "guide", "pain", "meal", "weight", "water", "week", "nutrition", "abstain",
]
CoachStatus = Literal["answered", "review", "urgent", "insufficient", "unavailable"]
MAX_COACH_TOOLS = 4
STATUS_PRIORITY: tuple[CoachStatus, ...] = (
    "urgent", "review", "answered", "insufficient", "unavailable",
)
# Tên công cụ model thấy → tên nội bộ.
TOOL_NAMES: dict[str, CoachTool] = {
    "log_meal": "meal", "log_weight": "weight", "log_water": "water", "report_pain": "pain",
    "today_workout": "today",
    "nutrition_today": "nutrition", "week_summary": "week", "exercise_guide": "guide",
}
# Chỉ hướng dẫn kỹ thuật cần model viết lời; các công cụ khác đã có câu do code viết.
WRITTEN_BY_MODEL: frozenset[CoachTool] = frozenset({"guide"})
# Công cụ ghi dữ liệu; model chỉ được nói "đã ghi" khi một trong các công cụ này đã chạy.
LOGGING_TOOLS: frozenset[CoachTool] = frozenset({"meal", "water", "weight"})
# Từ cấm §12.3 và tên công cụ nội bộ (lời model không được lộ ra cho người dùng).
FORBIDDEN_WORDS = ("chẩn đoán", "điều trị", "chữa", "bác sĩ ai", "thay thế bác sĩ", "đảm bảo giảm",
                   *TOOL_NAMES)
# Lời nhận đã làm việc mà công cụ chưa chạy (model nhỏ hay "ghi" bằng lời).
CLAIMED_ACTION = re.compile(r"\b(?:đã ghi|ghi rồi|ghi nhận|ghi lại|ghi vào|ghi báo|đã lưu)\b",
                            re.IGNORECASE)
REPLY_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
# Số nhỏ chỉ được miễn khi là số đếm («bước 1», «2 hiệp»); đi với đơn vị đo thì phải có trong nguồn.
MEASURED_UNIT = re.compile(
    r"\s*(?:%|kcal\b|calo\b|cal\b|kg\b|g\b|gam\b|gram\b|ml\b|l\b|lít\b|phút\b|giờ\b|tiếng\b"
    r"|lần\s*/\s*tuần|buổi\s*/\s*tuần|lần mỗi tuần|buổi mỗi tuần)",
    re.IGNORECASE,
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
WATER_MISSING = "Bạn uống bao nhiêu, ví dụ 1 ly hay 300 ml?"
GUIDE_FOUND = "Theo hướng dẫn trong kho bài tập:"
GUIDE_MISSING = "Mình chưa tìm thấy bài phù hợp trong kho hướng dẫn. Bạn thử hỏi theo tên bài."


# nnkienn: một lượt trước trong cuộc trò chuyện do client giữ, chỉ có chữ
class CoachTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


# nnkienn: tham số công cụ do model sinh, kiểm bằng Pydantic trước khi chạy
class WeightArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    weight_kg: Annotated[float, Field(ge=30, le=250, allow_inf_nan=False)]


# ml mỗi đơn vị; "ly"/"cốc" theo ly chuẩn của màn Nhật ký nước.
WATER_UNITS = {"ml": 1, "lít": 1000, "ly": WATER_GLASS_ML}
WATER_UNIT_WORDS = {"ml": r"ml", "lít": r"l|lít|lit", "ly": r"ly|cốc|coc"}
WATER_AMOUNT = re.compile(
    r"(\d+(?:[.,]\d+)?|nửa|một|hai|ba|bốn|năm)\s*(ml|lít|lit|l|ly|cốc|coc)\b", re.IGNORECASE,
)


# nnkienn: câu hỏi kỹ thuật cần tra kho hướng dẫn
class GuideArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1,
                                               max_length=400)]
    compare: bool = False


# nnkienn: công cụ không nhận tham số: model có gửi thêm gì cũng bỏ qua, danh tính luôn lấy từ phiên
class NoArgs(BaseModel):
    model_config = ConfigDict(extra="ignore")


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


# nnkienn: số cân lệch hơn 3 kg so với lần trước nên phải xác nhận mốc trước khi lưu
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


# nnkienn: câu trả lời kèm nguồn, bữa/cân đã tự lưu (để hoàn tác) hoặc dữ liệu cần xác nhận
@dataclass(frozen=True)
class CoachAnswer:
    status: CoachStatus
    message: str
    sources: tuple[Passage, ...] = ()
    meal: Meal | None = None
    suggestions: tuple[MealSuggestion, ...] = ()
    weight: CoachWeightDraft | None = None
    saved_weight: WeighIn | None = None
    saved_water: WaterEntry | None = None
    pain: CoachPainDraft | None = None
    summary: WeeklySummary | None = None
    results: tuple[CoachToolResult, ...] = ()


# nnkienn: các service theo phiên mà công cụ của agent được phép dùng
@dataclass
class CoachTools:
    actor: Actor
    message: str
    exercise_id: str | None
    guidance: ExerciseGuidanceService
    workouts: TodayWorkoutService
    meals: MealService
    tracking: TrackingService
    retriever: ExerciseRetriever
    completed: dict[CoachTool, CoachAnswer] = field(default_factory=dict)


# nnkienn: câu lệnh rõ ràng vẫn dùng được khi không có model
def explicit_tool(text: str) -> CoachTool | None:
    message = " ".join(terms(text))
    if re.match(r"^(?:(?:toi|minh|em) )?(?:da an|an|ghi bua(?: an)?|log meal)\b", message):
        return "meal"
    if re.match(r"^(?:(?:toi|minh|em) )?(?:can (?=nang\b|\d)|ghi can\b|log weight\b)", message):
        return "weight"
    if PAIN_COMMAND.match(text):
        return "pain"
    if re.match(r"^(?:(?:toi|minh|em) )?(?:da |vua |moi )?uong\b", message):
        return "water"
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


# nnkienn: chỉ xác nhận được vùng đau hoặc mức nghiêm trọng có trong tin nhắn
def reported_pain(message: str) -> Pain | None:
    if re.search(r"\b(dau rat nhieu|dau du doi|dau nghiem trong|severe pain)\b", message):
        return "urgent"
    if re.search(r"\b(dau keo dai|dau khong giam|van dau)\b", message):
        return "ongoing"
    joints: tuple[tuple[str, Pain], ...] = (("goi", "knee"), ("vai", "shoulder"), ("lung", "back"))
    matched = [joint for name, joint in joints if re.search(rf"\b{name}\b", message)]
    return matched[0] if len(matched) == 1 else None


# nnkienn: lỗi của lời model: số không có trong nguồn (kết quả công cụ, bối cảnh, lời người dùng;
# số đếm nhỏ ≤ 12 như bước 1, 2 hiệp được phép, trừ khi đi với đơn vị đo như kcal, kg, phút, %),
# từ cấm §12.3 hoặc tên công cụ nội bộ
def reply_problems(reply: str, sources: str, acted: bool = True) -> list[str]:
    text = reply.casefold()
    problems = [f"có từ không được dùng «{word}»" for word in FORBIDDEN_WORDS if word in text]
    if not acted and CLAIMED_ACTION.search(text):
        problems.append("nói đã ghi nhưng chưa gọi công cụ nào; cần ghi thì gọi công cụ")
    allowed = {re.sub(r"[.,]", "", value) for value in REPLY_NUMBER.findall(sources)}
    invented = [match.group() for match in REPLY_NUMBER.finditer(reply)
                if re.sub(r"[.,]", "", match.group()) not in allowed
                and not (match.group().isdigit() and int(match.group()) <= 12
                         and not MEASURED_UNIT.match(reply, match.end()))]
    if invented:
        problems.append(f"có số không có trong dữ liệu: {', '.join(dict.fromkeys(invented))}")
    return problems


# nnkienn: lượt viết lại: lời sai + phản hồi nêu đúng lỗi; dùng chung cho API và bộ đo
def retry_messages(messages: list[dict], reply: str, problems: list[str]) -> list[dict]:
    return [*messages, {"role": "assistant", "content": reply},
            {"role": "user", "content": COACH_RETRY_V1.format(problems="; ".join(problems))}]


# nnkienn: lời model không đạt thì nêu đúng lỗi và cho làm lại một lần (P0 §5), được gọi công cụ
# nếu lần đầu quên; vẫn sai thì trả None để dùng câu do code viết
async def checked_reply(
    model: ToolLLM, messages: list[dict], reply: str, sources: str, tools: CoachTools,
) -> str | None:
    problems = reply_problems(reply, sources, acted=bool(LOGGING_TOOLS & tools.completed.keys()))
    if not problems:
        return reply
    retry = retry_messages(messages, reply, problems)
    start = len(retry)
    try:
        text = await run_agent(model, retry, tools)
    except (LLMUnavailable, TimeoutError):
        return None
    sources += "".join("\n" + item["content"] for item in retry[start:] if item["role"] == "tool")
    acted = bool(LOGGING_TOOLS & tools.completed.keys())
    return None if text is None or reply_problems(text, sources, acted=acted) else text


# nnkienn: đau khi tập do code nhận trước model (như tín hiệu khẩn cấp) để không bị bỏ sót
def pain_signal(message: str) -> bool:
    words = " ".join(terms(message))
    return bool(re.search(r"\b(?:dau|nhoi)\b", words)) and reported_pain(words) is not None


# nnkienn: system prompt + bối cảnh cá nhân + các lượt trước; dùng chung cho API và bộ đo
def coach_messages(context: str, history: Sequence[dict], message: str) -> list[dict]:
    return [{"role": "system", "content": f"{COACH_AGENT_V2}\n\nBối cảnh: {context}"},
            *history, {"role": "user", "content": message}]


# nnkienn: kết quả công cụ gửi lại model ở dạng gọn; đoạn hướng dẫn gửi kèm để model trích
def tool_payload(answer: CoachAnswer) -> str:
    payload: dict = {"status": answer.status, "message": answer.message}
    if answer.sources:
        payload["passages"] = [{"exercise": p.title, "section": p.section, "text": p.text}
                               for p in answer.sources]
    return json.dumps(payload, ensure_ascii=False)


# nnkienn: bối cảnh cá nhân do code tính, đặt vào system prompt để model trả lời theo người dùng
async def personal_context(tools: CoachTools) -> str:
    daily = await tools.meals.today(tools.actor, 1, 0)
    return json.dumps({
        "ngay": str(daily.day),
        "calo_hom_nay": {"muc_tieu": daily.calorie_target, "da_an": daily.consumed_calories,
                         "con_lai": daily.remaining_calories},
        "dam_hom_nay_g": {"muc_tieu": daily.macro_targets.protein_g,
                          "da_an": daily.consumed_macros.protein_g,
                          "con_lai": daily.remaining_macros.protein_g},
        "buoi_tap_hom_nay": await tools.guidance.today_plan_answer(tools.actor),
        "bai_dang_xem": tools.exercise_id,
    }, ensure_ascii=False)


# nnkienn: một vòng agent: model chọn công cụ → code kiểm tham số và chạy → model viết lời
# (chỉ khi cần trích hướng dẫn). Trả lời văn của model, None nếu câu do code viết là đủ.
async def run_agent(model: ToolLLM, messages: list[dict], tools: CoachTools) -> str | None:
    for _ in range(MAX_COACH_TOOLS):
        async with asyncio.timeout(25):
            reply = await model.complete_tools(messages, COACH_TOOLS_V1)
        if not reply.tool_calls:
            return reply.text
        messages.append({"role": "assistant", "content": reply.text or "", "tool_calls": [
            {"id": call.id, "type": "function",
             "function": {"name": call.name, "arguments": call.arguments}}
            for call in reply.tool_calls
        ]})
        ran: set[CoachTool] = set()
        for call in reply.tool_calls:
            try:
                tool, answer = await run_tool_request(call, tools)
            except (ValidationError, ValueError) as error:
                content = json.dumps({"status": "error", "message": str(error)[:300]},
                                     ensure_ascii=False)
            else:
                ran.add(tool)
                tools.completed[tool] = answer
                content = tool_payload(answer)
            messages.append({"role": "tool", "tool_call_id": call.id, "content": content})
        if ran and not WRITTEN_BY_MODEL & tools.completed.keys():
            return None
    return None


# nnkienn: đổi tên công cụ của model sang công cụ nội bộ; tham số sai thì báo lỗi cho model
async def run_tool_request(call: ToolRequest, tools: CoachTools) -> tuple[CoachTool, CoachAnswer]:
    tool = TOOL_NAMES.get(call.name)
    if tool is None:
        raise ValueError(f"Không có công cụ {call.name}.")
    arguments = call.arguments or "{}"
    actor, message = tools.actor, tools.message
    match tool:
        case "meal":
            mentions = [grounded(item, message)
                        for item in MealMentions.model_validate_json(arguments).items]
            return tool, meal_answer(await tools.meals.log_mentions(
                actor, mentions, None, meal_type_in(message)))
        case "weight":
            weight = Decimal(str(WeightArgs.model_validate_json(arguments).weight_kg))
            said = {Decimal(value.replace(",", ".")) for value in WEIGHT_NUMBER.findall(message)}
            if weight not in said:
                return tool, CoachAnswer("insufficient", "Hãy nhập số cân, ví dụ 77,4 kg.")
            return tool, await weight_answer(tools, float(weight))
        case "guide":
            args = GuideArgs.model_validate_json(arguments)
            return tool, await guide_answer(tools, args.question, args.compare)
        case _:
            NoArgs.model_validate_json(arguments)
            return tool, await run_coach_call(CoachCall(tool, message), tools)


# nnkienn: chat ghi bữa qua cùng bước xem trước và chọn khẩu phần
def meal_answer(logged) -> CoachAnswer:
    names = ", ".join(item.name for item in logged.suggestions if item.amount_g is None)
    message = (f"Hãy chọn món hoặc nhập gram cho {names} trong Nhật ký."
               if names else "Bạn kiểm tra món và khẩu phần trong Nhật ký trước khi lưu nhé.")
    return CoachAnswer("review", message, suggestions=logged.suggestions)


# nnkienn: tự lưu số cân; lệch hơn 3 kg so với lần trước thì chờ xác nhận như màn Nhật ký
async def weight_answer(tools: CoachTools, weight_kg: float) -> CoachAnswer:
    reading, previous = await tools.tracking.preview_weight(tools.actor, weight_kg)
    if previous is not None:
        return CoachAnswer(
            "review", f"Số cân lệch hơn 3 kg so với lần trước ({previous.weight_kg:g} kg). "
            "Hãy xác nhận trước khi lưu.", weight=CoachWeightDraft(reading, previous))
    await tools.tracking.save_weight(tools.actor, reading, None)
    return CoachAnswer("answered", f"Đã ghi cân nặng {reading.weight_kg:g} kg.",
                       saved_weight=reading)


# nnkienn: ghi một lần uống vào ngày hôm nay của hồ sơ; số tổng do code tính
async def water_answer(tools: CoachTools, amount_ml: float) -> CoachAnswer:
    ml = round(amount_ml)
    if not 1 <= ml <= 3000:
        return CoachAnswer("insufficient", "Mỗi lần ghi từ 1 đến 3000 ml nước.")
    day = await tools.tracking.water_day(tools.actor, None, 1, 0)
    entry, _ = await tools.tracking.save_water(tools.actor, uuid4(), day.day, ml)
    total = day.total_ml + ml
    message = f"Đã ghi {ml} ml nước. Hôm nay bạn uống {total}/{day.goal_ml} ml."
    return CoachAnswer("answered", message, saved_water=entry)


# nnkienn: nguồn hướng dẫn cho model trích; câu do code viết khi không có model
async def guide_answer(tools: CoachTools, question: str, compare: bool) -> CoachAnswer:
    sources = await tools.guidance.guide_sources(
        tools.actor, tools.retriever, question, tools.exercise_id, compare,
    )
    if not sources:
        return CoachAnswer("insufficient", GUIDE_MISSING)
    return CoachAnswer("answered", GUIDE_FOUND, sources=sources)


# nnkienn: chặn tín hiệu khẩn cấp trước AI, hỏi model nội bộ rồi dự phòng (khi đã đồng ý),
# không có model thì chạy câu lệnh rõ ràng; danh tính luôn lấy từ phiên
async def coach_answer(
    tools: CoachTools, history: Sequence[CoachTurn], llm: ToolLLM | None,
    backup: AIBackup | None, limit: Callable[[str], Awaitable[None]],
) -> CoachAnswer:
    actor, message = tools.actor, tools.message
    authorize(actor, "chat", actor.profile_id)
    if has_urgent_signal(message) or reported_pain(" ".join(terms(message))) == "urgent":
        return CoachAnswer("urgent", URGENT_ADVICE)
    await limit(str(actor.profile_id))
    context = await personal_context(tools)
    turns = [{"role": turn.role, "content": turn.content} for turn in history[-8:]]
    base = coach_messages(context, turns, message)
    if pain_signal(message):
        tools.completed["pain"] = await run_coach_call(CoachCall("pain", message), tools)
    before = set(tools.completed)  # Báo đau chỉ là bản nháp, chạy trước không chặn model dự phòng.
    reply: str | None = None
    answered_by_model = False
    for model in (llm, "backup"):
        if model == "backup":
            if backup is None or tools.completed.keys() - before:
                break
            model = await backup.backup_for(actor, actor.profile_id)
        if model is None:
            continue
        messages = list(base)
        try:
            reply = await run_agent(model, messages, tools)
        except (LLMUnavailable, TimeoutError):
            if tools.completed.keys() - before:
                answered_by_model = True
                break
            continue
        answered_by_model = True
        sources = "\n".join([context, message, *(turn["content"] for turn in turns),
                             *(item["content"] for item in messages if item["role"] == "tool")])
        if reply:
            reply = await checked_reply(model, messages, reply, sources, tools)
        break
    if not answered_by_model:
        await run_explicit(tools)
    return combine(tools.completed, reply)


# nnkienn: luồng không LLM: câu lệnh rõ ràng, phần còn lại tra kho hướng dẫn bằng BM25
async def run_explicit(tools: CoachTools) -> None:
    calls, unresolved = explicit_calls(tools.message) if tools.exercise_id is None else (
        [], [tools.message],
    )
    for call in calls[:MAX_COACH_TOOLS]:
        tools.completed[call.tool] = await run_coach_call(call, tools)
    if unresolved and len(tools.completed) < MAX_COACH_TOOLS:
        tools.completed["guide"] = await guide_answer(tools, unresolved[0], False)


# nnkienn: gộp kết quả công cụ; lời model (đã kiểm) thay câu mẫu khi có
def combine(completed: dict[CoachTool, CoachAnswer], reply: str | None) -> CoachAnswer:
    results = tuple(CoachToolResult(tool, item.status, item.message)
                    for tool, item in completed.items())
    if not completed:
        return CoachAnswer("answered", reply) if reply else CoachAnswer(
            "insufficient", "Mình có thể ghi bữa ăn, cân nặng, xem lịch tập và hướng dẫn bài tập.")
    guide, meal, weight = completed.get("guide"), completed.get("meal"), completed.get("weight")
    pain, week = completed.get("pain"), completed.get("week")
    coded = [item.message for tool, item in completed.items() if tool not in WRITTEN_BY_MODEL]
    written = reply if reply else "\n".join(
        item.message for tool, item in completed.items() if tool in WRITTEN_BY_MODEL)
    status = min((item.status for item in results), key=STATUS_PRIORITY.index)
    if reply and status == "insufficient":
        status = "answered"
    return CoachAnswer(
        status, "\n\n".join(dict.fromkeys(part for part in (*coded, written) if part)),
        sources=guide.sources if guide else (), meal=meal.meal if meal else None,
        suggestions=meal.suggestions if meal else (), weight=weight.weight if weight else None,
        saved_weight=weight.saved_weight if weight else None,
        saved_water=water.saved_water if (water := completed.get("water")) else None,
        pain=pain.pain if pain else None, summary=week.summary if week else None, results=results,
    )


# nnkienn: công cụ không cần tham số từ model, hoặc câu lệnh rõ ràng của luồng không LLM
async def run_coach_call(call: CoachCall, tools: CoachTools) -> CoachAnswer:
    actor, message = tools.actor, call.text
    match call.tool:
        case "today":
            return CoachAnswer("answered", await tools.guidance.today_plan_answer(actor))
        case "week":
            summary = await tools.tracking.weekly_summary(actor, actor.profile_id, None)
            return CoachAnswer("answered", summary.message, summary=summary)
        case "nutrition":
            daily = await tools.meals.today(actor, 1, 0)
            protein = daily.remaining_macros.protein_g
            extra = f" Đạm còn {protein:g} g." if protein is not None and protein > 0 else ""
            return CoachAnswer("answered", f"Hôm nay bạn đã ăn {daily.consumed_calories} trên "
                               f"{daily.calorie_target} kcal, còn {daily.remaining_calories} kcal."
                               + extra)
        case "meal":
            text = MEAL_COMMAND.sub("", message)
            if not text:
                return CoachAnswer("insufficient", "Hãy nhập tên món và lượng bạn đã ăn.")
            return meal_answer(await tools.meals.log(actor, text, None, None))
        case "weight":
            matches = WEIGHT_NUMBER.findall(message)
            weight = Decimal(matches[0].replace(",", ".")) if len(matches) == 1 else Decimal(0)
            if not 30 <= weight <= 250:
                return CoachAnswer("insufficient", "Hãy nhập một số cân, ví dụ 77,4 kg.")
            return await weight_answer(tools, float(weight))
        case "water":
            found = WATER_AMOUNT.findall(message)
            if len(found) != 1:
                return CoachAnswer("insufficient", WATER_MISSING)
            amount, unit = found[0]
            unit = next(key for key, words in WATER_UNIT_WORDS.items()
                        if re.fullmatch(words, unit, re.IGNORECASE))
            return await water_answer(tools, parse_number(amount) * WATER_UNITS[unit])
        case "pain":
            pain = reported_pain(" ".join(terms(tools.message)))
            if pain is None:
                return CoachAnswer("insufficient", "Bạn đang đau ở đầu gối, lưng hay vai?")
            workout = await tools.workouts.today_workout(actor)
            if workout.plan_id is None or workout.exercise is None:
                return CoachAnswer("insufficient", "Hãy mở bài đang tập để ghi báo đau.")
            draft = CoachPainDraft(
                workout.plan_id, workout.day, workout.revision, workout.exercise.exercise_id, pain,
            )
            return CoachAnswer("review", "Hãy xác nhận vùng đau của bài đang tập.", pain=draft)
        case "guide":
            return await guide_answer(tools, message, False)
        case _:
            return CoachAnswer("insufficient", "Mình có thể hỗ trợ tập luyện và ghi nhật ký Fit.")
