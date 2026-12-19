import json
from base64 import b64encode
from math import isfinite
from typing import Protocol
from zoneinfo import ZoneInfo

import httpx

from app.application.ai_calls import active_call
from app.config import Settings
from app.domain.ports.llm import LLMQuotaExceeded, LLMUnavailable, ToolReply, ToolRequest
from app.infrastructure.adapters.llm.metrics import (
    estimate_payload_cost_usd,
    to_nano_usd,
    usage_cost_usd,
)


# nnkienn: giao diện tối thiểu cho bộ giữ và đối soát trần lượt/ngân sách ngày của API ngoài
class BackupBudgetLimiter(Protocol):
    # nnkienn: giữ trước lượt và cận trên chi phí một cách nguyên tử
    async def reserve_backup_call(
        self,
        daily_limit: int,
        *,
        budget_nano: int | None = None,
        reserve_nano: int = 0,
        budget_tz: ZoneInfo | None = None,
    ) -> tuple[str, int, int] | None: ...

    # nnkienn: đối soát lại phần chênh sau khi nhận phản hồi 429 hoặc 2xx có usage
    async def reconcile_backup_budget(
        self, budget_key: str, delta_nano: int, expires_ms: int,
    ) -> None: ...


# nnkienn: kết nối tới nhà cung cấp ngoài, luôn gắn cầu dao lượt và trần USD cho mọi đường gọi
def backup_client(settings: Settings, limiter: BackupBudgetLimiter) -> httpx.AsyncClient:
    budget_tz = ZoneInfo(settings.ai_budget_timezone)
    budget_nano = to_nano_usd(settings.ai_daily_budget_usd, ceiling=False)

    # nnkienn: giữ trước lượt và cận trên chi phí ngay trước mọi request ra API ngoài
    async def reserve_backup_call(request: httpx.Request) -> None:
        if settings.llm_backup_daily_limit is None:
            raise LLMQuotaExceeded
        try:
            body = json.loads(request.content)
        except ValueError as error:
            raise LLMQuotaExceeded from error
        if not isinstance(body, dict) or not isinstance(body.get("model"), str):
            raise LLMQuotaExceeded
        is_embedding = request.url.path.endswith("/embeddings")
        estimated = estimate_payload_cost_usd(body, settings, embedding=is_embedding)
        if estimated is None:
            raise LLMQuotaExceeded
        reserved = await limiter.reserve_backup_call(
            settings.llm_backup_daily_limit,
            budget_nano=budget_nano,
            reserve_nano=to_nano_usd(estimated, ceiling=True),
            budget_tz=budget_tz,
        )
        if reserved is not None:
            request.extensions["ai_budget_reservation"] = (
                *reserved,
                body["model"],
                is_embedding,
            )

    # nnkienn: 429 hoàn phần giữ; 2xx có usage đối soát thật; 5xx/timeout/thiếu usage giữ bảo thủ
    async def reconcile_backup_call(response: httpx.Response) -> None:
        reservation = response.request.extensions.get("ai_budget_reservation")
        if reservation is None:
            return
        budget_key, expires_ms, reserved_nano, model, is_embedding = reservation
        if response.status_code == 429:
            await limiter.reconcile_backup_budget(budget_key, -reserved_nano, expires_ms)
            return
        if not response.is_success:
            return
        try:
            await response.aread()
            data = response.json()
        except (httpx.HTTPError, ValueError):
            return
        actual = usage_cost_usd(model, data, settings, embedding=is_embedding)
        if actual is None:
            return
        delta = to_nano_usd(actual, ceiling=True) - reserved_nano
        if delta != 0:
            await limiter.reconcile_backup_budget(budget_key, delta, expires_ms)

    client = httpx.AsyncClient(
        base_url=str(settings.llm_backup_base_url),
        timeout=httpx.Timeout(8, connect=2),
        headers={"Authorization": f"Bearer {settings.llm_backup_api_key.get_secret_value()}"},
        trust_env=False,
    )
    client.event_hooks["request"].append(reserve_backup_call)
    client.event_hooks["response"].append(reconcile_backup_call)
    return client


# nnkienn: chỉ đọc số token do nhà cung cấp báo, kể cả khi nội dung trả về sai
def model_response(response: httpx.Response, *, embedding: bool = False) -> dict:
    call = active_call.get()
    if call and response.status_code == 429:
        call.outcome = "quota"
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError
    usage = data.get("usage")
    if call and isinstance(usage, dict):
        for key, attr in (
            ("prompt_tokens", "input_tokens"), ("completion_tokens", "output_tokens"),
        ):
            value = usage.get(key)
            if type(value) is int and 0 <= value <= 2_147_483_647:
                setattr(call, attr, value)
        if embedding:
            call.output_tokens = 0
    return data


# nnkienn: phân loại lỗi giao thức mà không đưa nội dung lỗi vào dữ liệu đo
def failed_response(error: Exception) -> None:
    if call := active_call.get():
        if isinstance(error, httpx.TimeoutException):
            call.outcome = "timeout"
        elif not isinstance(error, httpx.HTTPError):
            call.outcome = "invalid_json"


# nnkienn: dùng JSON mode của Ollama qua API chat tương thích OpenAI
class OpenAICompatibleLLM:
    # nnkienn: phân biệt máy nội bộ và dự phòng kể cả khi dùng cùng tên model
    def __init__(self, client: httpx.AsyncClient, model: str, provider: str = "local") -> None:
        self.provider = provider
        self.client = client
        self.model = model

    # nnkienn: giới hạn độ dài, ép đúng JSON Schema khi có và ánh xạ lỗi của dịch vụ model
    async def complete_json(
        self, system: str, prompt: str, *, image: bytes | None = None, schema: dict | None = None,
    ) -> str:
        content = prompt if image is None else [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {
                "url": "data:image/jpeg;base64," + b64encode(image).decode("ascii"),
            }},
        ]
        options = {} if image is None else {"timeout": httpx.Timeout(45, connect=2)}
        try:
            response = await self.client.post(
                "chat/completions",
                json={
                    "model": self.model,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": content},
                    ],
                    "response_format": {"type": "json_object"} if schema is None else {
                        "type": "json_schema",
                        "json_schema": {"name": "answer", "schema": schema, "strict": True},
                    },
                    "temperature": 0,
                    "max_tokens": 1400 if image is None else 4096,
                },
                **options,
            )
            content = model_response(response)["choices"][0]["message"]["content"]
            if not isinstance(content, str) or not content.strip():
                raise ValueError
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError,
                AttributeError) as error:
            failed_response(error)
            raise LLMUnavailable from error
        return content


    # nnkienn: một lượt tool calling; tham số công cụ giữ nguyên chuỗi JSON để tầng trên kiểm
    async def complete_tools(self, messages: list[dict], tools: list[dict]) -> ToolReply:
        try:
            response = await self.client.post("chat/completions", json={
                "model": self.model, "messages": messages, "tools": tools,
                "temperature": 0, "max_tokens": 700,
            })
            message = model_response(response)["choices"][0]["message"]
            calls = tuple(
                ToolRequest(
                    str(call.get("id") or f"call-{index}"), call["function"]["name"],
                    arguments if isinstance(arguments := call["function"].get("arguments") or "{}",
                                            str) else json.dumps(arguments, ensure_ascii=False),
                )
                for index, call in enumerate(message.get("tool_calls") or [])
            )
            text = message.get("content")
            if not calls and not (isinstance(text, str) and text.strip()):
                raise ValueError
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError,
                AttributeError) as error:
            failed_response(error)
            raise LLMUnavailable from error
        return ToolReply(text.strip() if isinstance(text, str) else None, calls)


# nnkienn: lấy embedding theo lô từ Ollama hoặc API tương thích OpenAI
class OpenAICompatibleEmbedder:
    # nnkienn: chỉ yêu cầu số chiều khi model dự phòng có cấu hình
    def __init__(
        self, client: httpx.AsyncClient, model: str, dimensions: int | None = None,
        provider: str = "local",
    ) -> None:
        self.client = client
        self.model = model
        self.dimensions = dimensions
        self.provider = provider

    # nnkienn: xác thực số lượng và giá trị vector trước khi đưa vào index
    async def embed(self, texts: list[str]) -> list[list[float]]:
        try:
            payload = {"model": self.model, "input": texts}
            if self.dimensions is not None:
                payload["dimensions"] = self.dimensions
            response = await self.client.post("embeddings", json=payload)
            data = model_response(response, embedding=True)["data"]
            rows = sorted(data, key=lambda row: row["index"])
            if [row["index"] for row in rows] != list(range(len(texts))):
                raise LLMUnavailable
            vectors = [[float(value) for value in row["embedding"]] for row in rows]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, OverflowError) as error:
            failed_response(error)
            raise LLMUnavailable from error
        if any(not vector or not all(map(isfinite, vector))
               or (self.dimensions is not None and len(vector) != self.dimensions)
               for vector in vectors):
            raise LLMUnavailable
        return vectors


# nnkienn: kết nối dịch vụ cross-encoder qua mạng nội bộ Compose
class LocalReranker:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self.client = client

    # nnkienn: giữ điểm đúng thứ tự của lô đầu vào
    async def score(self, question: str, documents: list[str]) -> list[float]:
        try:
            response = await self.client.post(
                "/rerank", json={"query": question, "documents": documents}
            )
            scores = [float(score) for score in model_response(response)["scores"]]
        except (httpx.HTTPError, KeyError, TypeError, ValueError, OverflowError) as error:
            failed_response(error)
            raise LLMUnavailable from error
        if len(scores) != len(documents) or not all(map(isfinite, scores)):
            raise LLMUnavailable
        return scores
