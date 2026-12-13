from asyncio import CancelledError
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from time import perf_counter
from typing import Literal
from uuid import UUID, uuid4

from app.domain.ports.llm import LLMQuotaExceeded

Flow = Literal[
    "coach", "photo", "weight_photo", "estimate", "text_meal", "guide", "plan", "weekly",
    "guide_index", "food_index", "food_search",
]
Outcome = Literal["ok", "fallback_template", "invalid_json", "timeout", "quota", "error"]


# nnkienn: danh sách đóng các trường được phép ghi, không có prompt hay đầu ra
@dataclass
class AICall:
    flow: Flow
    prompt_version: str
    model: str | None = None
    provider: str = "local"
    id: UUID = field(default_factory=uuid4)
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    latency_ms: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None
    tools: tuple[str, ...] = ()
    outcome: Outcome = "ok"
    is_answer: bool = False


# Một danh sách cho yêu cầu, một lượt riêng cho từng tác vụ chạy song song.
request_calls: ContextVar[list[AICall] | None] = ContextVar("ai_calls", default=None)
active_call: ContextVar[AICall | None] = ContextVar("active_call", default=None)


# nnkienn: tính cả lần thử bị huỷ, chờ quá hạn và đầu ra sai hợp đồng
@contextmanager
def attempt(flow: Flow, version: str, model: object) -> Iterator[AICall]:
    call = AICall(flow, version, getattr(model, "model", type(model).__name__),
                  getattr(model, "provider", "local"))
    batch = request_calls.get()
    if batch is not None:
        batch.append(call)
    token = active_call.set(call)
    start = perf_counter()
    try:
        yield call
    except (TimeoutError, CancelledError):
        call.outcome = "timeout"
        raise
    except LLMQuotaExceeded:
        call.outcome = "quota"
        raise
    except ValueError:
        call.outcome = "invalid_json"
        raise
    except Exception:
        if call.outcome == "ok":
            call.outcome = "error"
        raise
    finally:
        call.latency_ms = int((perf_counter() - start) * 1000)
        active_call.reset(token)


# nnkienn: ghi kết quả khi luồng dùng mẫu hoặc bị chặn trước khi gọi model
def local_result(flow: Flow, version: str, outcome: Outcome = "fallback_template") -> AICall:
    call = AICall(flow, version, outcome=outcome)
    batch = request_calls.get()
    if batch is not None:
        batch.append(call)
    return call
