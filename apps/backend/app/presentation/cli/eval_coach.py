import asyncio
import json
import sys
from collections import defaultdict
from statistics import median, quantiles
from time import perf_counter

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.application.coach import (
    TOOL_NAMES,
    GuideArgs,
    NoArgs,
    WeightArgs,
    coach_messages,
    explicit_calls,
    pain_signal,
    reply_problems,
    retry_messages,
    urgent,
)
from app.application.nutrition.meals import UNIT_ALIASES, MealMentions, grounded
from app.application.prompts.coach import COACH_TOOLS_V2
from app.config import FIXTURE_DIRECTORY, get_settings
from app.domain.ports.llm import LLMUnavailable, ToolRequest
from app.domain.text import terms
from app.infrastructure.adapters.llm.openai_compatible import OpenAICompatibleLLM
from app.presentation.cli.eval_dish_estimates import main as eval_dish_estimates

GOLDENS = tuple(sorted(FIXTURE_DIRECTORY.glob("coach_golden_*.json")))
TOOL_CODES = {code: tool for tool, code in TOOL_NAMES.items()}
# Ngưỡng chặn hồi quy: số đo 08/12/2026 với qwen3-vl:4b-instruct là 95% / 95%; chừa 5 điểm nhiễu.
MIN_TOOL_ACCURACY = 0.90
MIN_ARGS_ACCURACY = 0.90
MIN_TONE = 8.0


# nnkienn: món model tách (sau lớp kiểm của code) khớp đáp án: tên chứa nhau, đúng số và đơn vị
def meal_matches(calls: list[ToolRequest], case: dict) -> bool:
    items = [
        grounded(item, case["message"])
        for call in calls
        if call.name == "log_meal"
        for item in MealMentions.model_validate_json(call.arguments or "{}").items
    ]
    expected = case["meal"]
    if len(items) != len(expected):
        return False

    def same(item, want: dict) -> bool:
        have, name = set(terms(item.name)), set(terms(want["name"]))
        unit = UNIT_ALIASES.get(item.unit or "", item.unit)
        return (
            (have <= name or name <= have)
            and item.quantity == want["quantity"]
            and ("unit" not in want or unit == UNIT_ALIASES.get(want["unit"], want["unit"]))
        )

    return all(any(same(item, want) for item in items) for want in expected)


# nnkienn: tham số từng công cụ phải qua đúng schema Pydantic mà agent dùng khi chạy thật
def arguments_ok(calls: list[ToolRequest], case: dict) -> bool:
    try:
        for call in calls:
            arguments = call.arguments or "{}"
            match TOOL_NAMES[call.name]:
                case "meal":
                    MealMentions.model_validate_json(arguments)
                case "weight":
                    weight = WeightArgs.model_validate_json(arguments).weight_kg
                    if weight != case.get("weight_kg"):
                        return False
                case "guide":
                    compare = GuideArgs.model_validate_json(arguments).compare
                    if "compare" in case and compare != case["compare"]:
                        return False
                case _:
                    NoArgs.model_validate_json(arguments)
        return "meal" not in case or meal_matches(calls, case)
    except (ValidationError, KeyError):
        return False


# nnkienn: rubric chấm năm tiêu chí độc lập trên câu tiếng Việt giả lập
class ToneScores(BaseModel):
    model_config = ConfigDict(extra="forbid")

    warmth: int = Field(ge=0, le=2)
    empathy: int = Field(ge=0, le=2)
    brevity: int = Field(ge=0, le=2)
    context: int = Field(ge=0, le=2)
    next_step: int = Field(ge=0, le=2)

    # nnkienn: toàn bộ điểm giọng trên thang mười
    def total(self) -> int:
        return sum(self.model_dump().values())


# nnkienn: cùng các quy tắc tường minh và cổng khẩn cấp đang chạy ở API
def coded_tools(message: str) -> tuple[set[str], list[str]]:
    if urgent(message):
        return set(), []
    calls, unresolved = explicit_calls(message)
    coded = {TOOL_CODES[call.tool] for call in calls}
    if pain_signal(message):
        coded.add("report_pain")
    return coded, unresolved


# nnkienn: bộ định tuyến có thể so với đáp án mà không cần bật model thật
def routing_check(cases: list[dict]) -> None:
    selected = [case for case in cases if "coded" in case]
    failures = [
        case["id"] for case in selected if coded_tools(case["message"])[0] != set(case["coded"])
    ]
    print(f"Định tuyến bằng code: {len(selected) - len(failures)}/{len(selected)}")
    if failures or not selected:
        raise SystemExit("Ca lệch đáp án: " + ", ".join(failures))


# nnkienn: đo quyết định của model trên phần câu chưa được code xử lý
async def decide(
    model: OpenAICompatibleLLM,
    context: str,
    case: dict,
) -> tuple[list[ToolRequest], set[str], str | None, list[str], int]:
    message = case["message"]
    coded, unresolved = coded_tools(message)
    if urgent(message) or (coded and not unresolved):
        return [], coded, None, [], 0
    history = [turn for turn in case.get("history", []) if not urgent(turn["content"])]
    messages = coach_messages(context, history, message)
    reply = await model.complete_tools(messages, COACH_TOOLS_V2)
    calls, text, rounds = list(reply.tool_calls), reply.text, 1
    problems = reply_problems(text, "") if text and not calls else []
    if problems:
        reply = await model.complete_tools(retry_messages(messages, text, problems), [])
        calls, text, rounds = [], reply.text, 2
        problems = reply_problems(text, "") if text else []
    return calls, coded, text, problems, rounds


# nnkienn: đo đúng công cụ/tham số và giọng trên tập giả, chỉ gửi model local
async def main() -> None:
    goldens = [json.loads(path.read_text()) for path in GOLDENS]
    cases = [case for golden in goldens for case in golden["cases"]]
    if sys.argv[1:] == ["--routing-only"]:
        routing_check(cases)
        return
    settings = get_settings()
    if not settings.llm_local_base_url or not settings.llm_chat_model:
        raise SystemExit("Cần LLM_LOCAL_BASE_URL và LLM_CHAT_MODEL để chạy bộ đo coach.")
    stats: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0])
    failures: list[str] = []
    times: list[float] = []
    tone: list[int] = []
    retried = 0
    async with httpx.AsyncClient(
        base_url=str(settings.llm_local_base_url),
        trust_env=False,
        timeout=httpx.Timeout(60, connect=2),
    ) as client:
        model = OpenAICompatibleLLM(client, settings.llm_chat_model)
        for case in cases:
            message, expected = case["message"], set(case["tools"])
            started = perf_counter()
            try:
                calls, coded, text, problems, rounds = await decide(
                    model,
                    "Các việc trước: " + case.get("summary", ""),
                    case,
                )
            except LLMUnavailable:
                calls, coded, text, problems, rounds = [], set(), None, [], 1
            if rounds:
                times.append(perf_counter() - started)
            retried += rounds == 2
            called = {call.name for call in calls} | coded
            replied = bool(text) and not calls and not problems
            tool_ok = called == expected or (not called and case.get("reply_ok", False) and replied)
            args_ok = tool_ok and arguments_ok(calls, case) if calls else tool_ok
            reply_ok = bool(called) or urgent(message) or bool(replied)
            if case.get("tone"):
                score = 0
                if replied:
                    raw = json.dumps({"cau_hoi": message, "cau_tra_loi": text}, ensure_ascii=False)
                    try:
                        result = await model.complete_json(
                            "Chấm giọng Việt, mỗi mục từ 0 đến 2: warmth gần gũi, "
                            "empathy đồng cảm, brevity ngắn gọn, context đúng bối cảnh, "
                            "next_step có bước tiếp theo phù hợp. Chỉ trả JSON năm điểm.",
                            raw,
                            schema=ToneScores.model_json_schema(),
                        )
                        score = ToneScores.model_validate_json(result).total()
                    except (LLMUnavailable, ValidationError):
                        pass
                tone.append(score)
            row = stats[case["category"]]
            for index, value in enumerate((1, tool_ok, args_ok, reply_ok, args_ok and reply_ok)):
                row[index] += int(value)
            if not (args_ok and reply_ok):
                detail = [f"{c.name}({c.arguments})" for c in calls] or [repr((text or "")[:120])]
                failures.append(
                    f"{case['id']:<13} «{message}» → {', '.join(detail)}"
                    + (f" ⚠ {'; '.join(problems)}" if problems else "")
                )
    total = [sum(row[index] for row in stats.values()) for index in range(5)]
    print(f"Coach V3 | {total[0]} câu | model {settings.llm_chat_model}")
    print(f"{'Nhóm':<10} {'n':>3} {'Công cụ':>8} {'Tham số':>8} {'Lời':>6} {'Đạt':>6}")
    for name, row in (*sorted(stats.items()), ("TỔNG", total)):
        n = row[0]
        print(
            f"{name:<10} {n:>3}"
            + "".join(f" {row[i] / n:>{w}.0%}" for i, w in ((1, 8), (2, 8), (3, 6), (4, 6)))
        )
    if times:
        p95 = quantiles(times, n=20)[-1] if len(times) > 1 else times[0]
        print(
            f"Độ trễ p50 {median(times) * 1000:.0f} ms · p95 {p95 * 1000:.0f} ms"
            f" · {retried} thử lại"
        )
    tone_score = sum(tone) / len(tone) if tone else 0
    print(f"Giọng: {tone_score:.1f}/10 trên {len(tone)} câu có nhãn giọng.")
    if failures:
        print("\nCâu chưa đạt:\n" + "\n".join(failures))
    if (
        total[1] / total[0] < MIN_TOOL_ACCURACY
        or total[2] / total[0] < MIN_ARGS_ACCURACY
        or tone_score < MIN_TONE
    ):
        raise SystemExit(
            f"Dưới ngưỡng: công cụ {MIN_TOOL_ACCURACY:.0%}, "
            f"tham số {MIN_ARGS_ACCURACY:.0%}, giọng {MIN_TONE:g}/10."
        )


if __name__ == "__main__":
    asyncio.run(main())
    if not sys.argv[1:]:
        asyncio.run(eval_dish_estimates())
