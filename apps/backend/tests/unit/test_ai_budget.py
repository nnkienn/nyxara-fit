from decimal import Decimal
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import ValidationError

from app.config import Settings
from app.domain.ports.llm import LLMQuotaExceeded
from app.infrastructure.adapters.llm.metrics import (
    estimate_payload_cost_usd,
    to_nano_usd,
    usage_cost_usd,
)
from app.infrastructure.adapters.llm.openai_compatible import backup_client

BASE = dict(database_url="db", redis_url="redis", auth_signing_key="x" * 32)
BACKUP = dict(
    llm_backup_base_url="https://example.invalid/v1",
    llm_backup_model="api-chat",
    llm_backup_provider="Hãng mẫu",
    llm_backup_api_key="test-key",
    llm_backup_daily_limit=100,
)


# nnkienn: thiếu giá cho model API hoặc thừa khoảng trắng đều báo lỗi ngay lúc khởi động
def test_startup_rejects_unpriced_or_padded_backup_models():
    with pytest.raises(ValidationError, match="AI_PRICES_PER_MILLION.*api-chat"):
        Settings(**BASE, **BACKUP)

    with pytest.raises(ValidationError, match="LLM_BACKUP_MODEL"):
        Settings(
            **BASE,
            **(BACKUP | {"llm_backup_model": " api-chat "}),
            ai_prices_per_million={"api-chat": (Decimal("0.15"), Decimal("0.60"))},
        )

    with pytest.raises(ValidationError, match="AI_PRICES_PER_MILLION.*api-vision"):
        Settings(
            **BASE,
            **BACKUP,
            llm_backup_vision_model="api-vision",
            ai_prices_per_million={"api-chat": (Decimal("0.15"), Decimal("0.60"))},
            ai_image_input_tokens={"api-vision": 25501},
        )

    with pytest.raises(ValidationError, match="AI_IMAGE_INPUT_TOKENS.*api-vision"):
        Settings(
            **BASE,
            **BACKUP,
            llm_backup_vision_model="api-vision",
            ai_prices_per_million={
                "api-chat": (Decimal("0.15"), Decimal("0.60")),
                "api-vision": (Decimal("0.50"), Decimal("1.50")),
            },
        )

    with pytest.raises(ValidationError, match="AI_PRICES_PER_MILLION.*api-embed"):
        Settings(
            **BASE,
            **BACKUP,
            llm_backup_embedding_model="api-embed",
            ai_prices_per_million={"api-chat": (Decimal("0.15"), Decimal("0.60"))},
        )

    valid = Settings(
        **BASE,
        **BACKUP,
        llm_backup_vision_model="api-vision",
        llm_backup_embedding_model="api-embed",
        ai_prices_per_million={
            "api-chat": (Decimal("0.15"), Decimal("0.60")),
            "api-vision": (Decimal("0.50"), Decimal("1.50")),
            "api-embed": (Decimal("0.02"), Decimal("0")),
        },
        ai_image_input_tokens={"api-vision": 25501},
    )
    assert valid.ai_daily_budget_usd == Decimal("5")
    assert valid.ai_budget_timezone == "Asia/Ho_Chi_Minh"


# nnkienn: đi qua EnvSettingsSource thật với biến môi trường rỗng, khoảng trắng, JSON hợp lệ và sai
def test_env_settings_source_handles_empty_and_json_ai_vars(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "db")
    monkeypatch.setenv("REDIS_URL", "redis")
    monkeypatch.setenv("AUTH_SIGNING_KEY", "x" * 32)
    monkeypatch.setenv("LLM_BACKUP_BASE_URL", "")
    monkeypatch.setenv("LLM_BACKUP_MODEL", "")
    monkeypatch.setenv("LLM_BACKUP_VISION_MODEL", "")
    monkeypatch.setenv("LLM_BACKUP_EMBEDDING_MODEL", "")
    monkeypatch.setenv("LLM_BACKUP_PROVIDER", "")
    monkeypatch.setenv("LLM_BACKUP_API_KEY", "")
    monkeypatch.setenv("LLM_BACKUP_DAILY_LIMIT", "")
    monkeypatch.setenv("LLM_BACKUP_EMBEDDING_DIMENSIONS", "  ")
    monkeypatch.setenv("AI_PRICES_PER_MILLION", "")
    monkeypatch.setenv("AI_IMAGE_INPUT_TOKENS", "   ")
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "")
    monkeypatch.setenv("AI_ERROR_THRESHOLD_PCT", " ")
    monkeypatch.setenv("AI_BUDGET_TIMEZONE", "")

    loaded = Settings()
    assert loaded.ai_prices_per_million == {}
    assert loaded.ai_image_input_tokens == {}
    assert loaded.ai_daily_budget_usd == Decimal("5")
    assert loaded.ai_error_threshold_pct == 10
    assert loaded.ai_budget_timezone == "Asia/Ho_Chi_Minh"
    assert loaded.llm_backup_daily_limit is None
    assert loaded.llm_backup_embedding_dimensions is None

    # JSON hợp lệ từ env
    monkeypatch.setenv("AI_PRICES_PER_MILLION", '{"api-chat":[0.15,0.6]}')
    monkeypatch.setenv("AI_IMAGE_INPUT_TOKENS", '{"api-vision":8192}')
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "12.5")
    parsed = Settings()
    assert parsed.ai_prices_per_million == {"api-chat": (Decimal("0.15"), Decimal("0.6"))}
    assert parsed.ai_image_input_tokens == {"api-vision": 8192}
    assert parsed.ai_daily_budget_usd == Decimal("12.5")

    # JSON sai cú pháp hoặc không phải object → báo lỗi rõ
    monkeypatch.setenv("AI_PRICES_PER_MILLION", "{bad-json")
    with pytest.raises(ValidationError, match="AI_PRICES_PER_MILLION"):
        Settings()

    monkeypatch.setenv("AI_PRICES_PER_MILLION", "[1,2]")
    with pytest.raises(ValidationError, match="AI_PRICES_PER_MILLION"):
        Settings()

    monkeypatch.setenv("AI_PRICES_PER_MILLION", "")
    monkeypatch.setenv("AI_BUDGET_TIMEZONE", "Invalid/Zone")
    with pytest.raises(ValidationError, match="AI_BUDGET_TIMEZONE"):
        Settings()


# nnkienn: ước tính cận trên theo UTF-8 byte (gồm tool_calls), cận ảnh theo model và chặn thiếu cận
def test_strict_upper_bound_cost_estimation_and_reconciliation():
    settings = Settings(
        **BASE,
        **BACKUP,
        llm_backup_vision_model="api-vision",
        llm_backup_embedding_model="api-embed",
        ai_prices_per_million={
            "api-chat": (Decimal("1.00"), Decimal("2.00")),
            "api-vision": (Decimal("1.00"), Decimal("2.00")),
            "api-embed": (Decimal("0.10"), Decimal("0")),
        },
        ai_image_input_tokens={"api-vision": 6000},
    )
    # Chuỗi tiếng Việt nhiều dấu có số byte UTF-8 lớn hơn nhiều so với ước tính cũ len/2.
    dense_text = "phở bò đặc biệt 12345! " * 30
    tool_args = '{"query":"' + dense_text + '"}'
    chat_body = {
        "model": "api-chat",
        "messages": [
            {"role": "system", "content": "Hệ thống"},
            {"role": "user", "content": dense_text},
            {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call-1",
                        "type": "function",
                        "function": {"name": "search", "arguments": tool_args},
                    }
                ],
            },
        ],
        "max_tokens": 700,
    }
    chat_est = estimate_payload_cost_usd(chat_body, settings)
    assert chat_est is not None
    # Giả sử usage thật lớn hơn ước tính cũ (len/2 ≈ 350 token), cận trên mới vẫn lớn hơn usage.
    actual_high_usage = usage_cost_usd(
        "api-chat",
        {"usage": {"prompt_tokens": 1800, "completion_tokens": 700}},
        settings,
    )
    assert actual_high_usage is not None and chat_est >= actual_high_usage

    # Thiếu max_tokens hoặc có phần content lạ → không xác định được cận → trả None.
    assert estimate_payload_cost_usd(
        {"model": "api-chat", "messages": [{"role": "user", "content": "hi"}]},
        settings,
    ) is None
    assert estimate_payload_cost_usd(
        {
            "model": "api-chat",
            "messages": [{"role": "user", "content": [{"type": "audio", "data": "abc"}]}],
            "max_tokens": 100,
        },
        settings,
    ) is None

    # Ảnh base64 100 KB dùng đúng cận trên ai_image_input_tokens của model (6000), không đếm base64.
    vision_body = {
        "model": "api-vision",
        "messages": [
            {"role": "system", "content": "Đọc ảnh"},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Quan sát"},
                    {
                        "type": "image_url",
                        "image_url": {"url": "data:image/jpeg;base64," + "A" * 100_000},
                    },
                ],
            },
        ],
        "max_tokens": 4096,
    }
    vision_est = estimate_payload_cost_usd(vision_body, settings)
    assert vision_est is not None
    expected_floor = (Decimal("1.00") * 6000 + Decimal("2.00") * 4096) / 1_000_000
    assert expected_floor <= vision_est < Decimal("0.02")

    # Model ảnh không khai báo trong ai_image_input_tokens → không có mặc định → trả None để chặn.
    unconfigured_vision = settings.model_copy(update={"ai_image_input_tokens": {}})
    assert estimate_payload_cost_usd(vision_body, unconfigured_vision) is None

    embed_est = estimate_payload_cost_usd(
        {"model": "api-embed", "input": ["phở bò"]}, settings, embedding=True,
    )
    assert embed_est is not None and embed_est > 0
    assert estimate_payload_cost_usd(
        {"model": "api-embed", "input": []}, settings, embedding=True,
    ) is None

    actual = usage_cost_usd(
        "api-chat",
        {"usage": {"prompt_tokens": 100, "completion_tokens": 200}},
        settings,
    )
    assert actual == Decimal("0.0005")
    assert to_nano_usd(actual) == 500_000
    assert usage_cost_usd("api-chat", {"choices": []}, settings) is None


# nnkienn: payload thiếu cận (thiếu max_tokens hoặc ảnh chưa có trần token) bị từ chối ngay
@pytest.mark.anyio
async def test_backup_client_rejects_unbounded_payload_with_quota_exceeded():
    settings = Settings(
        **BASE,
        **BACKUP,
        ai_prices_per_million={"api-chat": (Decimal("1.00"), Decimal("2.00"))},
    )
    limiter = AsyncMock()
    sent = []

    # nnkienn: ghi nhận mọi request lọt qua hook (kỳ vọng bằng 0)
    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={})

    client = backup_client(settings, limiter)
    client._transport = httpx.MockTransport(respond)
    try:
        with pytest.raises(LLMQuotaExceeded):
            await client.post(
                "chat/completions",
                json={"model": "api-chat", "messages": [{"role": "user", "content": "hi"}]},
            )
        with pytest.raises(LLMQuotaExceeded):
            await client.post(
                "chat/completions",
                json={
                    "model": "api-chat",
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {
                                    "type": "image_url",
                                    "image_url": {"url": "data:image/jpeg;base64,AA=="},
                                },
                            ],
                        }
                    ],
                    "max_tokens": 100,
                },
            )
    finally:
        await client.aclose()
    assert not sent and not limiter.reserve_backup_call.await_count
