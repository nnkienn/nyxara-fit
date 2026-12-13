from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import get_args
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import Date, cast, delete, func, insert, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.application.ai_calls import AICall, Flow, Outcome, request_calls
from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.config import Settings
from app.domain.errors import NotFound
from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.health.models import health_consents
from app.infrastructure.adapters.llm.models import ai_calls, ai_questions


# nnkienn: thiếu giá hoặc usage thì để trống, tránh báo sai là miễn phí
def cost(call: AICall, settings: Settings) -> Decimal | None:
    if call.model is None:
        return Decimal(0)
    prices = settings.ai_prices_per_million.get(call.model)
    if prices is None or call.input_tokens is None or call.output_tokens is None:
        return None
    return (prices[0] * call.input_tokens + prices[1] * call.output_tokens) / 1_000_000


# nnkienn: giữ khoá đến khi ghi xong để việc rút đồng ý xoá được cả Redis và Postgres
async def consent_held(db: AsyncSession, profile_id: UUID, started: datetime) -> bool:
    await db.execute(select(profiles.c.id).where(
        profiles.c.id == profile_id,
    ).with_for_update(read=True))
    consent = await db.scalar(select(health_consents.c.accepted_at).where(
        health_consents.c.profile_id == profile_id,
        health_consents.c.version == HEALTH_CONSENT_VERSION,
    ))
    return consent is not None and consent <= started


# nnkienn: ghi một lô sau khi các nhánh song song kết thúc, kể cả khi API trả lỗi
@asynccontextmanager
async def collect_calls(
    factory: async_sessionmaker, settings: Settings, profile_id: UUID | None,
) -> AsyncIterator[None]:
    started = datetime.now(UTC)
    batch: list[AICall] = []
    token = request_calls.set(batch)
    try:
        yield
    finally:
        request_calls.reset(token)
        if batch:
            # Với câu mẫu, đo đến lúc có kết quả, gồm cả thời gian đợi model lỗi.
            for call in batch:
                if call.model is None:
                    call.latency_ms = int((call.started_at - started).total_seconds() * 1000)
                    call.started_at = started
            request_id = uuid4()
            async with factory.begin() as db:
                if profile_id is None or await consent_held(db, profile_id, started):
                    await db.execute(insert(ai_calls), [
                        dict(asdict(c), profile_id=profile_id, request_id=request_id,
                             cost_usd=cost(c, settings)) for c in batch
                    ])


# nnkienn: đổi đánh giá hoặc bỏ chia sẻ sẽ xoá luôn câu hỏi đã đính kèm
async def save_feedback(
    db: AsyncSession, profile_id: UUID, call_id: UUID, feedback: str, question: str | None,
) -> None:
    c = ai_calls.c
    saved = await db.scalar(update(ai_calls).where(
        c.profile_id == profile_id, c.id == call_id, c.flow == "coach", c.is_answer,
    ).values(feedback=feedback).returning(c.id))
    if saved is None:
        raise NotFound("Mình không tìm thấy câu trả lời này.")
    await db.execute(delete(ai_questions).where(ai_questions.c.call_id == call_id))
    if question is not None:
        await db.execute(insert(ai_questions).values(
            call_id=call_id, question=question, consented_at=datetime.now(UTC),
        ))


# nnkienn: thống kê ngày và nhóm, không trả dữ liệu định danh
@dataclass(frozen=True)
class AIMetric:
    day: date
    flow: Flow | None
    model: str | None
    total: int
    cost_usd: float
    unpriced: int
    p50_ms: float
    p95_ms: float
    outcome_pct: dict[str, float]
    down_pct: float | None
    error_pct: float
    cost_alert: bool
    error_alert: bool


# nnkienn: tính phân vị trên từng lượt thực tế, cảnh báo trên tổng cả ngày
async def dashboard(db: AsyncSession, settings: Settings) -> list[AIMetric]:
    c = ai_calls.c
    zone = ZoneInfo("Asia/Ho_Chi_Minh")
    start = datetime.combine(datetime.now(zone).date() - timedelta(days=6), time.min, zone)
    day = cast(func.timezone(zone.key, c.started_at), Date)
    outcomes = get_args(Outcome)
    query = select(
        day.label("day"), c.flow, c.model, func.count().label("total"),
        func.coalesce(func.sum(c.cost_usd), 0).label("cost"),
        func.count().filter(c.cost_usd.is_(None)).label("unpriced"),
        func.percentile_cont(0.5).within_group(c.latency_ms).label("p50"),
        func.percentile_cont(0.95).within_group(c.latency_ms).label("p95"),
        func.count(c.feedback).label("votes"),
        func.count().filter(c.feedback == "down").label("down"),
        *(func.count().filter(c.outcome == key).label(key) for key in outcomes),
    ).where(c.started_at >= start).group_by(
        day, func.grouping_sets(tuple_(c.flow, c.model), tuple_()),
    ).order_by(day.desc(), c.flow.nulls_first(), c.model)
    result = []
    for row in (await db.execute(query)).mappings():
        total = row["total"]
        errors = sum(row[key] for key in ("invalid_json", "timeout", "error")) * 100 / total
        daily = row["flow"] is None
        result.append(AIMetric(
            row["day"], row["flow"], row["model"], total, float(row["cost"]), row["unpriced"],
            row["p50"], row["p95"], {key: row[key] * 100 / total for key in outcomes},
            row["down"] * 100 / row["votes"] if row["votes"] else None, errors,
            daily and row["cost"] > settings.ai_daily_budget_usd,
            daily and errors > settings.ai_error_threshold_pct,
        ))
    return result


# nnkienn: giữ hợp đồng Prometheus, lấy số liệu chung cho mọi tiến trình từ Postgres
async def prometheus_text(db: AsyncSession) -> str:
    c = ai_calls.c
    rows = await db.execute(select(
        c.flow, c.outcome, func.count(), func.sum(c.latency_ms),
    ).group_by(c.flow, c.outcome).order_by(c.flow, c.outcome))
    lines = [
        "# TYPE fit_ai_requests_total counter",
        "# TYPE fit_ai_request_duration_seconds summary",
    ]
    for flow, outcome, count, duration in rows:
        labels = f'operation="{flow}",outcome="{outcome}"'
        lines.extend((
            f"fit_ai_requests_total{{{labels}}} {count}",
            f"fit_ai_request_duration_seconds_count{{{labels}}} {count}",
            f"fit_ai_request_duration_seconds_sum{{{labels}}} {duration / 1000:.6f}",
        ))
    return "\n".join(lines) + "\n"
