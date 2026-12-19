import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import ROUND_CEILING, Decimal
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

NANO_USD = Decimal(1_000_000_000)
MESSAGE_FRAMING_TOKENS = 16


# nnkienn: đọc cận trên token ảnh theo model cấu hình; thiếu thì trả None để chặn vượt trần
def image_tokens_for(model: str, settings: Settings) -> int | None:
    return settings.ai_image_input_tokens.get(model)


# nnkienn: đo số byte UTF-8 làm cận trên số token (mỗi byte ≤ 1 token)
def _utf8_bytes(value: str) -> int:
    return len(value.encode("utf-8"))


# nnkienn: đo số byte UTF-8 của đối tượng JSON để chặn vượt trần với schema/tools/tool_calls
def _json_utf8_bytes(value: object) -> int:
    return _utf8_bytes(json.dumps(value, ensure_ascii=False, separators=(",", ":")))


# nnkienn: đổi số tiền USD sang nguyên nano-USD (làm tròn lên khi dự phòng để không vượt trần)
def to_nano_usd(amount: Decimal, *, ceiling: bool = True) -> int:
    scaled = amount * NANO_USD
    if ceiling:
        return int(scaled.to_integral_value(rounding=ROUND_CEILING))
    return int(scaled)


# nnkienn: tính chi phí USD từ bảng giá cấu hình theo số token vào và ra
def token_cost_usd(
    model: str, input_tokens: int, output_tokens: int, settings: Settings,
) -> Decimal | None:
    prices = settings.ai_prices_per_million.get(model)
    if prices is None:
        return None
    return (prices[0] * input_tokens + prices[1] * output_tokens) / 1_000_000


# nnkienn: đọc chi phí thật từ trường usage của phản hồi API để đối soát ngân sách ngày
def usage_cost_usd(
    model: str, data: object, settings: Settings, *, embedding: bool = False,
) -> Decimal | None:
    if not isinstance(data, dict):
        return None
    usage = data.get("usage")
    if not isinstance(usage, dict):
        return None
    input_tokens = usage.get("prompt_tokens")
    output_tokens = 0 if embedding else usage.get("completion_tokens")
    if (
        type(input_tokens) is not int
        or type(output_tokens) is not int
        or input_tokens < 0
        or output_tokens < 0
    ):
        return None
    return token_cost_usd(model, input_tokens, output_tokens, settings)


# nnkienn: tính cận trên chi phí payload HTTP (UTF-8 byte + ảnh + max_tokens thật), thiếu trả None
def estimate_payload_cost_usd(
    body: dict, settings: Settings, *, embedding: bool = False,
) -> Decimal | None:
    model = body.get("model")
    if not isinstance(model, str) or not model:
        return None
    if embedding:
        raw_inputs = body.get("input")
        if isinstance(raw_inputs, str):
            items = [raw_inputs]
        elif (
            isinstance(raw_inputs, list)
            and raw_inputs
            and all(isinstance(item, str) for item in raw_inputs)
        ):
            items = raw_inputs
        else:
            return None
        est_input = sum(max(1, _utf8_bytes(item)) for item in items)
        return token_cost_usd(model, est_input, 0, settings)

    messages = body.get("messages")
    if not isinstance(messages, list) or not messages:
        return None
    raw_max = (
        body.get("max_tokens") if "max_tokens" in body else body.get("max_completion_tokens")
    )
    if type(raw_max) is not int or raw_max <= 0:
        return None

    text_bytes = 0
    image_tokens = 0
    per_image = image_tokens_for(model, settings)
    known_msg_keys = {"role", "content", "name", "tool_call_id", "tool_calls"}
    for msg in messages:
        if not isinstance(msg, dict):
            return None
        for key in ("role", "name", "tool_call_id"):
            val = msg.get(key)
            if val is None:
                continue
            if not isinstance(val, str):
                return None
            text_bytes += _utf8_bytes(val)
        content = msg.get("content")
        if isinstance(content, str):
            text_bytes += _utf8_bytes(content)
        elif isinstance(content, list):
            for part in content:
                if not isinstance(part, dict):
                    return None
                part_type = part.get("type")
                if part_type == "image_url":
                    if per_image is None:
                        return None
                    image_tokens += per_image
                elif part_type == "text" and isinstance(part.get("text"), str):
                    text_bytes += _utf8_bytes(part["text"])
                else:
                    return None
        elif content is not None:
            return None
        tool_calls = msg.get("tool_calls")
        if tool_calls is not None:
            if not isinstance(tool_calls, list):
                return None
            text_bytes += _json_utf8_bytes(tool_calls)
        for extra_key, extra_val in msg.items():
            if extra_key not in known_msg_keys and extra_val is not None:
                text_bytes += _json_utf8_bytes(extra_val)

    for extra_field in ("tools", "response_format"):
        if body.get(extra_field) is not None:
            text_bytes += _json_utf8_bytes(body[extra_field])
    est_input = max(1, text_bytes + MESSAGE_FRAMING_TOKENS * len(messages) + image_tokens)
    return token_cost_usd(model, est_input, raw_max, settings)


# nnkienn: thiếu giá hoặc usage thì để trống, tránh báo sai là miễn phí
def cost(call: AICall, settings: Settings) -> Decimal | None:
    if call.model is None:
        return Decimal(0)
    if call.input_tokens is None or call.output_tokens is None:
        return None
    return token_cost_usd(call.model, call.input_tokens, call.output_tokens, settings)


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


# nnkienn: tính phân vị trên từng lượt thực tế, cảnh báo trên tổng cả ngày cùng múi giờ trần chi phí
async def dashboard(db: AsyncSession, settings: Settings) -> list[AIMetric]:
    c = ai_calls.c
    zone = ZoneInfo(settings.ai_budget_timezone)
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
            daily and row["cost"] >= settings.ai_daily_budget_usd,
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
