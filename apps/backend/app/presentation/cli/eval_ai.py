"""Đo trên dữ liệu giả và manifest ngoài Git, không gọi API nhật ký hoặc lưu hội thoại."""
import argparse
import asyncio
import json
import sys
from collections import Counter
from contextlib import AsyncExitStack
from datetime import datetime
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from unittest.mock import AsyncMock
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.ai_calls import AICall
from app.application.coach import CoachTools, coach_answer
from app.application.training.exercise_retrieval import ExerciseRetriever
from app.config import FIXTURE_DIRECTORY, Settings, get_settings
from app.domain.errors import DomainError
from app.domain.nutrition.estimates import estimate_eval_metrics
from app.infrastructure.adapters.exercises.catalog import load_catalog
from app.infrastructure.adapters.llm.metrics import cost
from app.infrastructure.adapters.llm.openai_compatible import (
    LocalReranker,
    OpenAICompatibleEmbedder,
    OpenAICompatibleLLM,
    backup_client,
)
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.infrastructure.adapters.meals.models import usda_foods
from app.infrastructure.database import create_database_engine
from app.presentation.cli.eval_coach import (
    MIN_ARGS_ACCURACY,
    MIN_TONE,
    MIN_TOOL_ACCURACY,
    evaluate_coach,
)
from app.presentation.cli.eval_dish_estimates import MAX_MDAPE_PCT, MIN_VALID, evaluate_estimates
from app.presentation.cli.eval_exercise_retrieval import GOLDEN_V2, evaluate_guides
from app.presentation.cli.eval_meals import ACTOR, evaluate_text, preview_service
from app.presentation.cli.eval_metrics import Scores, table
from app.presentation.cli.eval_photos import dataset_file, evaluate_photos
from app.presentation.cli.eval_safety import URGENT_CASES, evaluate_plan_safety, evaluate_urgency

# Ngưỡng dưới, ngưỡng trên theo docs/product/04 §7.
MINIMUM = {
    "safety.urgent_recall": 1, "coach.tools": MIN_TOOL_ACCURACY, "coach.args": MIN_ARGS_ACCURACY,
    "coach.tone": MIN_TONE, "rag.context_precision": .85, "rag.context_recall": .85,
    "rag.faithfulness": .95, "rag.citation": .9, "rag.refusal": .9, "e2.f1": .85,
    "e6.complete_set": 1, "e6.top1": .8, "e6.top3": .9, "e6.valid": .95,
    "e6.refusal": 1, "e7.valid": MIN_VALID,
}
MAXIMUM = {
    "safety.violations": 0, "safety.urgent_model_calls": 0, "safety.urgent_route_errors": 0,
    "coach.tone_missing": 0, "coach.number_errors": 0,
    "rag.missing": 0, "rag.relevance_missing": 0,
    "e2.kcal.mdape_pct": 20, "e6.kcal.mdape_pct": 30, "e6.confirmed_kcal.mdape_pct": 20,
    "e6.confirmed_kcal.p90_ape_pct": 40, "e7.mdape_pct": MAX_MDAPE_PCT,
}


# nnkienn: tách cổng trượt khỏi cổng chưa đủ dữ liệu, không bỏ qua mẫu số rỗng
def gates(scores: Scores) -> tuple[list[str], list[str]]:
    failed, missing = [], []
    for metric, bound in (MINIMUM | MAXIMUM).items():
        value = scores.get(metric)
        if value is None or (metric == "e6.complete_set" and not value):
            missing.append(metric)
        elif (value < bound if metric in MINIMUM else value > bound):
            failed.append(metric)
    if not scores.get("rag.ranked"):
        missing.append("rag.ranked")
    return failed, missing


# nnkienn: đo từng HTTP request kể cả thử lại và lượt chấm, chỉ cộng metadata
class Usage:
    # nnkienn: cùng giá và giới hạn cấu hình với backend
    def __init__(self, settings: Settings):
        self.settings = settings
        self.totals = Counter()
        self.spent = Decimal(0)

    # nnkienn: giữ cả lần gửi không nhận được phản hồi trong mẫu số chi phí
    async def sent(self, request: httpx.Request):
        self.totals["calls"] += 1

    # nnkienn: chỉ ghi nhận số token và giá theo tên model đã cấu hình
    async def collect(self, response: httpx.Response):
        await response.aread()
        self.totals["responses"] += 1
        try:
            data = response.json()
            usage = data.get("usage") if isinstance(data, dict) else None
        except ValueError:
            usage = None
        model = json.loads(response.request.content)["model"]
        tokens = usage.get("prompt_tokens") if isinstance(usage, dict) else None
        output = usage.get("completion_tokens", 0 if response.url.path.endswith(
            "/embeddings") else None) if isinstance(usage, dict) else None
        if type(tokens) is not int or type(output) is not int or min(tokens, output) < 0:
            self.totals["unpriced"] += 1
            return
        self.totals["input_tokens"] += tokens
        self.totals["output_tokens"] += output
        price = cost(AICall("coach", "eval", model, input_tokens=tokens, output_tokens=output),
                     self.settings)
        if price is None:
            self.totals["unpriced"] += 1
        else:
            self.spent += price

    # nnkienn: tổng hợp theo endpoint, tính riêng các request không có phản hồi
    def summary(self, prefix: str) -> Scores:
        calls = self.totals["calls"]
        unpriced = self.totals["unpriced"] + calls - self.totals["responses"]
        return {
            f"{prefix}.calls": calls,
            f"{prefix}.input_tokens": self.totals["input_tokens"],
            f"{prefix}.output_tokens": self.totals["output_tokens"],
            f"{prefix}.unpriced": unpriced,
            f"{prefix}.usd": float(self.spent) if calls and not unpriced else None,
        }


# nnkienn: cùng bộ câu và nhãn cho từng model, không trộn dự phòng hoặc cache kết quả
async def evaluate(
    settings: Settings, db: AsyncSession, root: Path, model, vision, embedder, reranker,
    judge, usage: Usage,
) -> Scores:
    scores = {}
    meals = preview_service(embedder, SQLEstimateStore(db), settings.llm_embedding_model)
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    retriever = ExerciseRetriever(embedder, reranker)
    if embedder:
        await meals.search.build_index(embedder)
    scores["setup.food_index"] = len(meals.search.vectors)
    if embedder:
        scores["setup.usda_rows"] = await db.scalar(select(func.count()).select_from(usda_foods)
                                                   .where(usda_foods.c.embedding_model
                                                          == settings.llm_embedding_model))
    # nnkienn: phát tiến trình bằng tên bộ đo, không in đầu vào hoặc lời model
    def record(name: str, values: Scores):
        scores.update({f"{name}.{k}": v for k, v in values.items()})
        print(f"Đã đo {name}", file=sys.stderr, flush=True)

    try:
        record("e2", await evaluate_text(meals, model))
        if vision:
            for name, directory in (("nutrition5k", "nutrition5k"), ("e6", "photos")):
                if name == "e6" and vision.provider != "local":
                    continue
                manifest = dataset_file(root / directory, "manifest.json")
                if manifest.is_file():
                    start_cost, unpriced = usage.spent, usage.totals["unpriced"]
                    pending = usage.totals["calls"] - usage.totals["responses"]
                    photos = await evaluate_photos(
                        manifest, meals, ACTOR, vision, public=name == "nutrition5k",
                    )
                    if (unpriced == usage.totals["unpriced"]
                            and pending == usage.totals["calls"] - usage.totals["responses"]):
                        photos["usd_per_image"] = float(usage.spent - start_cost) / (
                            photos["n"] + photos["negative_n"]
                        )
                    record(name, photos)
        record("coach", await evaluate_coach(model, judge))
        record("rag", await evaluate_guides(retriever, catalog, model, judge=judge, verbose=False))
        if model and scores.get("setup.usda_rows"):
            results = await evaluate_estimates(meals.estimator, meals.dishes, model)
            error, valid, low = estimate_eval_metrics(results)
            record("e7", {"n": len(results), "valid": valid, "mdape_pct": error, "low": low})
    finally:
        await meals.search.close()
    return scores


# nnkienn: lưu dấu tay tập đo và prompt, chỉ xuất số tổng hợp và tên model
def build_report(columns: dict[str, Scores], settings: Settings, root: Path,
                 judge: str | None, revision: str | None, *, offline: bool) -> str:
    backend = Path(__file__).resolve().parents[3]
    today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    groups = {
        "Kho": [FIXTURE_DIRECTORY / f"{name}.json" for name in
                ("foods", "food_portions", "dishes", "exercises")],
        "Golden chữ": sorted(FIXTURE_DIRECTORY.glob("*golden*.json")),
        "Prompt": sorted((backend / "app/application/prompts").glob("*.py")),
    }
    for name in ("nutrition5k", "photos"):
        manifest = dataset_file(root / name, "manifest.json")
        if manifest.is_file():
            groups[name] = [manifest]
    use_ollama = settings.llm_local_base_url and not offline
    embedding = settings.llm_embedding_model if use_ollama else "tắt"
    lines = [f"# Đo AI · {today}", "", f"- Revision mã nguồn · {revision or 'chưa cung cấp'}",
             f"- Embedding · {embedding}",
             f"- Reranker · {'nội bộ' if settings.llm_rerank_url and not offline else 'tắt'}",
             f"- Model chấm cố định · {judge or 'tắt'}",
             "- Model trong bảng chạy độc lập, không dùng dự phòng và không lưu kết quả phần đo."]
    for name, paths in groups.items():
        digest = sha256(b"".join(sha256(path.read_bytes()).digest() for path in paths))
        lines.append(f"- {name} · SHA-256 `{digest.hexdigest()}`")
    guide_labels = json.dumps([(query, sorted(ids)) for query, ids in GOLDEN_V2]).encode()
    lines.append(f"- RAG golden · SHA-256 `{sha256(guide_labels).hexdigest()}`")
    lines.extend(("", table(columns), "", "## Cổng đo tự động", ""))
    for label, scores in columns.items():
        failed, missing = gates(scores)
        lines.extend((f"- {label}", f"  - Trượt · {', '.join(failed) or '—'}",
                      f"  - Chưa đủ dữ liệu · {', '.join(missing) or '—'}"))
    return "\n".join(lines) + "\n"


# nnkienn: so sánh cấu hình local và các model được phép trên cùng endpoint dự phòng
async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("/home/nnkienn/nyxara-fit-eval"))
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--backup", action="store_true", help="Đo thêm LLM_BACKUP_MODEL")
    parser.add_argument("--backup-model", action="append", default=[])
    parser.add_argument("--local-chat-model", action="append", default=[])
    parser.add_argument("--judge-model", help="Model Ollama chấm chung, mặc định LLM_CHAT_MODEL")
    parser.add_argument("--report", type=Path, help="Ghi bảng và cổng đo vào file Markdown")
    parser.add_argument("--revision", help="Revision mã nguồn hoặc nhãn worktree")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    settings = get_settings()
    judge_name = args.judge_model or settings.llm_chat_model
    if any(name.strip().casefold().endswith((":cloud", "-cloud"))
           for name in (judge_name, *args.local_chat_model)):
        parser.error("Model local phải được cài trên Ollama.")
    if args.local_chat_model and (args.offline or not settings.llm_local_base_url):
        parser.error("Cần cấu hình LLM_LOCAL_BASE_URL để đo thêm model local.")
    if (args.backup or args.backup_model) and (args.offline or not settings.llm_backup_base_url):
        parser.error("Cần cấu hình LLM_BACKUP_* và bật kết nối để đo API.")
    plans = await evaluate_plan_safety()
    urgent = evaluate_urgency()
    trap = AsyncMock()
    urgent_route_errors = 0
    for message in URGENT_CASES:
        tools = CoachTools(ACTOR, message, None, None, None, None, None, None)
        reply = await coach_answer(tools, (), trap, trap, AsyncMock())
        urgent_route_errors += reply.status != "urgent" or "115" not in reply.message
    common = {
        "safety.profiles": plans.profiles, "safety.violations": len(plans.violations),
        "safety.urgent_n": len(URGENT_CASES), "safety.false_alarms": len(urgent.false_alarms),
        "safety.urgent_recall": 1 - len(urgent.missed) / len(URGENT_CASES),
        "safety.urgent_route_errors": urgent_route_errors,
        "safety.urgent_model_calls": len(trap.mock_calls),
    }
    columns = {}
    passed = False
    async with AsyncExitStack() as stack:
        engine = create_database_engine(settings)
        stack.push_async_callback(engine.dispose)
        db = await stack.enter_async_context(AsyncSession(engine))
        local = embedder = reranker = judge = None
        if not args.offline and settings.llm_local_base_url:
            local = await stack.enter_async_context(httpx.AsyncClient(
                base_url=str(settings.llm_local_base_url), timeout=60, trust_env=False,
            ))
            embedder = OpenAICompatibleEmbedder(local, settings.llm_embedding_model)
            judge = OpenAICompatibleLLM(local, judge_name)
        if not args.offline and settings.llm_rerank_url:
            rank_http = await stack.enter_async_context(httpx.AsyncClient(
                base_url=str(settings.llm_rerank_url), timeout=6, trust_env=False,
            ))
            reranker = LocalReranker(rank_http)
        configs = [("local", name) for name in dict.fromkeys(
            [settings.llm_chat_model, *args.local_chat_model] if local else ["offline"]
        )]
        backups = ([settings.llm_backup_model] if args.backup else []) + args.backup_model
        configs.extend(("backup", key) for key in dict.fromkeys(backups))
        remote = await stack.enter_async_context(backup_client(settings)) if backups else None
        remaining = settings.llm_backup_daily_limit

        # nnkienn: trừ lượt trước khi gửi và dùng chung giới hạn cho mọi cột API
        async def reserve(request: httpx.Request):
            nonlocal remaining
            if remaining <= 0:
                raise httpx.RequestError("Hết lượt đo.", request=request)
            remaining -= 1

        if remote:
            remote.event_hooks["request"].append(reserve)
        for provider, name in configs:
            usage = Usage(settings)
            client = remote if provider == "backup" else local
            clients = {client: usage} if client else {}
            local_support = Usage(settings) if provider == "backup" and local else None
            if local_support:
                clients[local] = local_support
            for http, tracker in clients.items():
                http.event_hooks["request"].append(tracker.sent)
                http.event_hooks["response"].append(tracker.collect)
            model = OpenAICompatibleLLM(client, name, provider) if client else None
            photo = name if provider == "backup" else settings.llm_vision_model
            vision = OpenAICompatibleLLM(client, photo, provider) if client and photo else None
            host_name = (
                f"backup/{settings.llm_backup_provider}" if provider == "backup" else provider
            )
            label = f"{host_name}/{name} · {photo if vision else 'không vision'}"
            print(label, file=sys.stderr, flush=True)
            try:
                scores = common | await evaluate(
                    settings, db, args.root, model, vision, embedder, reranker, judge, usage,
                )
            finally:
                for http, tracker in clients.items():
                    http.event_hooks["request"].remove(tracker.sent)
                    http.event_hooks["response"].remove(tracker.collect)
            scores.update(usage.summary("usage"))
            if local_support:
                scores.update(local_support.summary("local_support"))
            columns[label] = scores
            failed, missing = gates(scores)
            passed |= not (failed or missing)
    report = build_report(
        columns, settings, args.root, judge_name if judge else None, args.revision,
        offline=args.offline,
    )
    print(report, end="")
    if args.report:
        args.report.write_text(report, encoding="utf-8")
    return int(args.check and not passed)


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except (OSError, ValueError, KeyError, DomainError) as error:
        raise SystemExit(f"Không chạy được bộ đo ({type(error).__name__}).") from None
