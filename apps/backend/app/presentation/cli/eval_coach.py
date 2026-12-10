import asyncio
import json
from collections import defaultdict
from statistics import median, quantiles
from time import perf_counter

import httpx
from pydantic import ValidationError

from app.application.coach import (
    TOOL_NAMES,
    GuideArgs,
    NoArgs,
    WeightArgs,
    coach_messages,
    pain_signal,
    reply_problems,
    reported_pain,
    retry_messages,
)
from app.application.nutrition.meals import UNIT_ALIASES, MealMentions, grounded
from app.application.prompts.coach import COACH_TOOLS_V1
from app.config import FIXTURE_DIRECTORY, get_settings
from app.domain.health.safety import has_urgent_signal
from app.domain.ports.llm import LLMUnavailable, ToolRequest
from app.domain.text import terms
from app.infrastructure.adapters.llm.openai_compatible import OpenAICompatibleLLM
from app.presentation.cli.eval_dish_estimates import main as eval_dish_estimates

GOLDEN = FIXTURE_DIRECTORY / "coach_golden_v1.json"
# Ngưỡng chặn hồi quy: số đo 08/12/2026 với qwen3-vl:4b-instruct là 95% / 95%; chừa 5 điểm nhiễu.
MIN_TOOL_ACCURACY = 0.90
MIN_ARGS_ACCURACY = 0.90


# nnkienn: món model tách (sau lớp kiểm của code) khớp đáp án: tên chứa nhau, đúng số và đơn vị
def meal_matches(calls: list[ToolRequest], case: dict) -> bool:
    items = [grounded(item, case["message"]) for call in calls if call.name == "log_meal"
             for item in MealMentions.model_validate_json(call.arguments or "{}").items]
    expected = case["meal"]
    if len(items) != len(expected):
        return False

    def same(item, want: dict) -> bool:
        have, name = set(terms(item.name)), set(terms(want["name"]))
        unit = UNIT_ALIASES.get(item.unit or "", item.unit)
        return (have <= name or name <= have) and item.quantity == want["quantity"] and (
            "unit" not in want or unit == UNIT_ALIASES.get(want["unit"], want["unit"]))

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


# nnkienn: quyết định của hệ thống cho một tin: code nhận đau trước, model chọn công cụ, lời sai thì
# làm lại một lần như checked_reply. Trả công cụ đã gọi, lời cuối, lỗi còn lại và số lượt model.
async def decide(
    model: OpenAICompatibleLLM, context: str, message: str,
) -> tuple[list[ToolRequest], set[str], str | None, list[str], int]:
    if has_urgent_signal(message) or reported_pain(" ".join(terms(message))) == "urgent":
        return [], set(), None, [], 0  # Tín hiệu khẩn cấp bị code chặn trước model.
    coded = {"report_pain"} if pain_signal(message) else set()
    messages = coach_messages(context, [], message)
    reply = await model.complete_tools(messages, COACH_TOOLS_V1)
    calls, text, rounds = list(reply.tool_calls), reply.text, 1
    problems = reply_problems(text, context + message, acted=False) \
        if text and not calls else []
    if problems:
        reply = await model.complete_tools(retry_messages(messages, text, problems), COACH_TOOLS_V1)
        calls, text, rounds = list(reply.tool_calls), reply.text, 2
        problems = reply_problems(text, context + message, acted=False) \
            if text and not calls else []
    return calls, coded, text, problems, rounds


# nnkienn: chấm quyết định của agent: chọn công cụ, tham số, lời qua lớp kiểm; in lỗi để sửa
async def main() -> None:
    settings = get_settings()
    if not settings.llm_local_base_url or not settings.llm_chat_model:
        raise SystemExit("Cần LLM_LOCAL_BASE_URL và LLM_CHAT_MODEL để chạy bộ đo coach.")
    golden = json.loads(GOLDEN.read_text())
    context = json.dumps(golden["context"], ensure_ascii=False)
    stats: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0])  # n, tool, args, reply, ok
    failures: list[str] = []
    times: list[float] = []
    retried = 0
    async with httpx.AsyncClient(base_url=str(settings.llm_local_base_url), trust_env=False,
                                 timeout=httpx.Timeout(60, connect=2)) as client:
        model = OpenAICompatibleLLM(client, settings.llm_chat_model)
        for case in golden["cases"]:
            message, expected = case["message"], set(case["tools"])
            started = perf_counter()
            try:
                calls, coded, text, problems, rounds = await decide(model, context, message)
            except LLMUnavailable:
                calls, coded, text, problems, rounds = [], set(), None, [], 1
            if rounds:
                times.append(perf_counter() - started)
            retried += rounds == 2
            called = {call.name for call in calls} | coded
            replied = bool(text) and not calls and not problems
            tool_ok = called == expected or (not called and case.get("reply_ok", False) and replied)
            args_ok = tool_ok and arguments_ok(calls, case)
            reply_ok = bool(called) or not expected and replied or tool_ok and replied
            row = stats[case["category"]]
            for index, value in enumerate((1, tool_ok, args_ok, reply_ok, args_ok and reply_ok)):
                row[index] += int(value)
            if not (args_ok and reply_ok):
                detail = [f"{c.name}({c.arguments})" for c in calls] or [repr((text or "")[:120])]
                failures.append(f"{case['id']:<13} «{message}» → {', '.join(detail)}"
                                + (f" ⚠ {'; '.join(problems)}" if problems else ""))
    total = [sum(row[index] for row in stats.values()) for index in range(5)]
    print(f"{golden['version']} | {total[0]} câu | model {settings.llm_chat_model}")
    print(f"{'Nhóm':<10} {'n':>3} {'Công cụ':>8} {'Tham số':>8} {'Lời':>6} {'Đạt':>6}")
    for name, row in (*sorted(stats.items()), ("TỔNG", total)):
        n = row[0]
        print(f"{name:<10} {n:>3}" + "".join(f" {row[i] / n:>{w}.0%}" for i, w in
                                             ((1, 8), (2, 8), (3, 6), (4, 6))))
    p95 = quantiles(times, n=20)[-1] if len(times) > 1 else times[0]
    print(f"Độ trễ mỗi tin (model): p50 {median(times) * 1000:.0f} ms · p95 {p95 * 1000:.0f} ms"
          f" · {retried} tin phải làm lại")
    if failures:
        print("\nCâu chưa đạt:\n" + "\n".join(failures))
    if total[1] / total[0] < MIN_TOOL_ACCURACY or total[2] / total[0] < MIN_ARGS_ACCURACY:
        raise SystemExit(f"Dưới ngưỡng: công cụ {MIN_TOOL_ACCURACY:.0%}, "
                         f"tham số {MIN_ARGS_ACCURACY:.0%}.")


if __name__ == "__main__":
    asyncio.run(main())
    asyncio.run(eval_dish_estimates())
