import inspect
import json
from collections import deque
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from functools import partial
from io import BytesIO
from unittest.mock import Mock
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from PIL import Image
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession
from test_food_tracking import photo_decision, photo_observation
from test_meals import prepare_health, sign_in

from app.config import Settings
from app.domain.ports.llm import ToolReply, ToolRequest
from app.infrastructure.adapters.auth import rate_limiter
from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.api import main as api_main
from app.presentation.cli.seed_usda import seed

API_PRIMARY_SETTINGS = {
    "llm_local_base_url": "",
    "llm_chat_model": "",
    "llm_vision_model": "",
    "llm_backup_base_url": "https://backup.invalid/v1",
    "llm_backup_model": "api-chat",
    "llm_backup_vision_model": "api-vision",
    "llm_backup_embedding_model": "api-embed",
    "llm_backup_embedding_dimensions": 3,
    "llm_backup_provider": "Hãng mẫu",
    "llm_backup_api_key": "test-key",
    "llm_backup_daily_limit": 50,
    "ai_prices_per_million": {
        "api-chat": (Decimal("0.15"), Decimal("0.60")),
        "api-vision": (Decimal("0.15"), Decimal("0.60")),
        "api-embed": (Decimal("0.02"), Decimal("0")),
    },
    "ai_image_input_tokens": {"api-vision": 4096},
}


# nnkienn: tạo ảnh PNG nhỏ dùng cho các endpoint ảnh mà không cần tệp ngoài
def _png_bytes(width: int = 16, height: int = 16) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (width, height)).save(buf, format="PNG")
    return buf.getvalue()


# nnkienn: bật cấu hình API làm model chính (không Ollama) trên app.state trong ca test fake
def _configure_api_primary(state, chat_model: FakeLLM, vision_model: FakeLLM) -> None:
    state.llm = None
    state.food_tracking_vision = None
    state.settings = state.settings.model_copy(
        update={
            "llm_local_base_url": "",
            "llm_chat_model": "",
            "llm_vision_model": "",
            "llm_backup_base_url": "https://backup.example.org/v1",
            "llm_backup_provider": "Nhà cung cấp thử nghiệm",
            "llm_backup_model": "api-chat-v1",
            "llm_backup_vision_model": "api-vision-v1",
        }
    )
    state.llm_backup = chat_model
    state.llm_backup_vision = vision_model


# nnkienn: chặn HTTP thật của backup_http và embedding_http qua httpx.MockTransport từ lifespan
@pytest.fixture
def api_primary_http(monkeypatch):
    recorded: list[tuple[str, dict]] = []
    chat_responses: deque = deque()

    # nnkienn: ghi nhận đúng payload JSON gửi ra ngoài và phát kịch bản chat/vision/embedding
    async def respond(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "backup.invalid"
        assert request.headers["authorization"] == "Bearer test-key"
        body = json.loads(request.content)
        recorded.append((request.url.path, body))
        if request.url.path == "/v1/embeddings":
            assert body["model"] == "api-embed" and body["dimensions"] == 3
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"index": i, "embedding": [1.0, 0.0, 0.0]}
                        for i in range(len(body["input"]))
                    ]
                },
            )
        assert request.url.path == "/v1/chat/completions"
        assert chat_responses, f"Gọi ngoài kịch bản: {body['model']}"
        nxt = chat_responses.popleft()
        message = nxt(body) if callable(nxt) else nxt
        if inspect.isawaitable(message):
            message = await message
        return httpx.Response(200, json={"choices": [{"message": message}]})

    settings = Settings(**API_PRIMARY_SETTINGS)
    monkeypatch.setattr(api_main, "get_settings", Mock(return_value=settings))
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        partial(httpx.AsyncClient, transport=httpx.MockTransport(respond)),
    )
    return recorded, chat_responses


# nnkienn: cô lập cửa sổ hạn mức ngày của Redis (theo múi giờ ngân sách) cho bộ kiểm thử HTTP thật
@pytest.fixture
async def api_primary_quota_day(monkeypatch):
    tz = ZoneInfo("Asia/Ho_Chi_Minh")
    day = datetime.now(UTC) + timedelta(days=14)
    local_day = day.astimezone(tz).date()

    # nnkienn: cố định thời điểm kiểm thử đúng múi giờ yêu cầu
    class FixedClock(datetime):
        # nnkienn: trả thời điểm cố định đã đổi sang múi giờ yêu cầu
        @classmethod
        def now(cls, zone=None):
            return day.astimezone(zone) if zone is not None else day.replace(tzinfo=None)

    monkeypatch.setattr(rate_limiter, "datetime", FixedClock)
    keys = (
        f"fit:llm-backup:{local_day}",
        f"fit:llm-budget:{local_day}",
        f"fit:llm-budget-alert:{local_day}",
    )
    async with api_main.Redis.from_url(api_main.get_settings().redis_url) as redis:
        await redis.delete(*keys)
        try:
            yield keys[0]
        finally:
            await redis.delete(*keys)


# nnkienn: không Ollama — đồng ý mới gọi công cụ coach và API ảnh; chưa đồng ý thì 0 request ngoài
@pytest.mark.anyio
async def test_api_primary_coach_and_photos_require_consent_without_ollama(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state

    label = {
        "name": "Sữa hạt mẫu",
        "unit": "ml",
        "reference_kcal": 45,
        "protein_g": 2,
        "fat_g": 1.5,
        "carb_g": 5,
    }
    backup_chat = FakeLLM(
        ToolReply(None, (ToolRequest("c1", "nutrition_today", "{}"),)),
        ToolReply("Mình xem calo hôm nay giúp bạn nhé.", ()),
    )
    backup_vision = FakeLLM(
        photo_observation("Trứng chiên"),
        json.dumps({"items": [photo_decision("trung-chien", factor=1)]}),
        json.dumps({"label": label}),
        '{"weight_kg":68.5}',
    )
    _configure_api_primary(state, backup_chat, backup_vision)

    # (b) Chưa đồng ý: 0 request ra API ngoài, coach dùng luồng không LLM, ảnh mời bật đồng ý.
    explicit = await client.post(
        "/coach/messages", headers=headers, json={"message": "Hôm nay còn bao nhiêu calo?"},
    )
    assert explicit.status_code == 200 and explicit.json()["status"] == "answered"
    open_q = await client.post(
        "/coach/messages",
        headers=headers,
        json={"message": "hôm nay tình hình của mình ổn chưa nhỉ"},
    )
    assert open_q.status_code == 200 and open_q.json()["status"] == "insufficient"
    assert not backup_chat.calls

    photo_headers = {**headers, "Content-Type": "image/png"}
    image = _png_bytes()
    for url in ("/meals/log/photo", "/foods/labels/photo", "/weight-logs/recognition/photo"):
        blocked = await client.post(url, headers=photo_headers, content=image)
        assert blocked.status_code == 503
        detail = blocked.json()["detail"].lower()
        assert "đồng ý" in detail and "nhập tay" in detail
    assert not backup_vision.calls

    # (a) Bật đồng ý: không Ollama nhưng coach gọi được công cụ + câu mở, ảnh món/nhãn/cân chạy.
    prefs = "/profiles/me/ai-preferences"
    notice = (await client.get(prefs, headers=headers)).json()["notice"]
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": True})
    ).is_success

    coached = await client.post(
        "/coach/messages",
        headers=headers,
        json={"message": "hôm nay tình hình của mình ổn chưa nhỉ"},
    )
    assert coached.status_code == 200, coached.text
    body = coached.json()
    assert body["status"] == "answered"
    assert body["results"][0]["tool"] == "nutrition"
    assert "Mình xem calo hôm nay giúp bạn nhé." in body["message"]
    assert len(backup_chat.calls) == 2

    meal_photo = await client.post("/meals/log/photo", headers=photo_headers, content=image)
    assert meal_photo.status_code == 200, meal_photo.text
    assert meal_photo.json()["suggestions"][0]["dish_id"] == "trung-chien"
    assert meal_photo.json()["suggestions"][0]["calories"] == 116

    label_photo = await client.post(
        "/foods/labels/photo", headers=photo_headers, content=_png_bytes(20, 16),
    )
    assert label_photo.status_code == 200 and label_photo.json() == label

    weight_photo = await client.post(
        "/weight-logs/recognition/photo", headers=photo_headers, content=_png_bytes(24, 16),
    )
    assert weight_photo.status_code == 200 and weight_photo.json() == {"weight_kg": 68.5}
    assert len(backup_vision.calls) == 4

    # Rút đồng ý: ngừng gọi API ngoài ngay.
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": False})
    ).is_success
    revoked_photo = await client.post(
        "/meals/log/photo", headers=photo_headers, content=_png_bytes(28, 16),
    )
    assert revoked_photo.status_code == 503
    assert len(backup_vision.calls) == 4


# nnkienn: lọc email, số điện thoại, tên hồ sơ và tên người nhà trước khi ra API; chặn khẩn cấp
@pytest.mark.anyio
async def test_api_primary_redacts_identifiers_and_blocks_urgent(auth_case):
    client, mail, connection = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)

    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await db.execute(
            update(profiles).where(profiles.c.id == UUID(profile)).values(display_name="Anh Nam")
        )
    family = await client.post(
        "/auth/managed-profiles", headers=headers, json={"display_name": "Bác Hoa"},
    )
    assert family.status_code == 201, family.text

    backup_chat = FakeLLM(
        ToolReply(None, (ToolRequest("c1", "nutrition_today", "{}"),)),
        ToolReply("Mình kiểm tra giúp bạn ngay nè.", ()),
    )
    backup_vision = FakeLLM()
    _configure_api_primary(client._transport.app.state, backup_chat, backup_vision)

    prefs = "/profiles/me/ai-preferences"
    notice = (await client.get(prefs, headers=headers)).json()["notice"]
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": True})
    ).is_success

    # (d) Câu khẩn cấp không bao giờ đi ra model.
    emergency = await client.post(
        "/coach/messages", headers=headers, json={"message": "Mình đang đau ngực khó thở quá"},
    )
    assert emergency.status_code == 200
    assert emergency.json()["status"] == "urgent" and "115" in emergency.json()["message"]
    assert not backup_chat.calls

    # (c) + (d) Tin nhắn và lịch sử có PII cùng lượt khẩn cấp cũ đều được lọc sạch trước khi ra API.
    reply = await client.post(
        "/coach/messages",
        headers=headers,
        json={
            "message": (
                "Anh Nam và bac hoa (nam.private@example.org., SĐT0912345678, +84 909 111 222) "
                "hỏi hôm nay tình hình ổn chưa"
            ),
            "history": [
                {"role": "user", "content": "Lúc nãy mình bị khó thở quá"},
                {"role": "assistant", "content": "Bạn dừng tập ngay và gọi cấp cứu."},
                {"role": "user", "content": "Bác Hoa dùng hoa@example.org. và 0988777666"},
            ],
        },
    )
    assert reply.status_code == 200, reply.text
    assert reply.json()["status"] == "answered"
    assert len(backup_chat.calls) == 2

    outbound = "\n".join(call.system + "\n" + call.prompt for call in backup_chat.calls)
    for leaked in (
        "Anh Nam",
        "anh nam",
        "Bác Hoa",
        "bac hoa",
        "nam.private@example.org",
        "hoa@example.org",
        "0912345678",
        "+84 909 111 222",
        "0988777666",
        "khó thở",
        "gọi cấp cứu",
    ):
        assert leaked not in outbound


# nnkienn: kiểm qua HTTP thật (lifespan + MockTransport): embedding lọc PII, estimate ảnh, rút giữa
@pytest.mark.anyio
async def test_api_primary_real_http_embedding_photo_estimate_and_midflow_revoke(
    api_primary_http, api_primary_quota_day, auth_case,
):
    recorded, chat_responses = api_primary_http
    client, mail, connection = auth_case
    state = client._transport.app.state
    assert state.llm is None and state.food_tracking_vision is None
    assert state.llm_backup is not None and state.llm_backup.model == "api-chat"
    assert state.llm_backup_vision is not None and state.llm_backup_vision.model == "api-vision"
    assert await state.food_search.index_task

    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed(
            db,
            [
                {
                    "fdc_id": 991201,
                    "name": "Cooked sample",
                    "release": "fixture",
                    "kcal": 200.0,
                    "protein_g": 10.0,
                    "fat_g": 5.0,
                    "carb_g": 20.0,
                }
            ],
            state.food_search.embedder,
            "api-embed",
        )
    recorded.clear()

    profile, headers = await sign_in(client, mail)
    assert (await client.post("/billing/trial", headers=headers)).status_code == 200
    await prepare_health(client, profile, headers)
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await db.execute(
            update(profiles).where(profiles.c.id == UUID(profile)).values(display_name="Anh Nam")
        )
    assert (
        await client.post(
            "/auth/managed-profiles", headers=headers, json={"display_name": "Bác Hoa"},
        )
    ).status_code == 201

    prefs = "/profiles/me/ai-preferences"
    notice = (await client.get(prefs, headers=headers)).json()["notice"]
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": True})
    ).is_success

    # (1) Embedding truy vấn tìm món qua HTTP thật phải lọc email, SĐT, tên hồ sơ và tên người nhà.
    search_resp = await client.get(
        "/foods",
        params={"q": "món lạ Anh Nam Bác Hoa a@example.org. SĐT0912345678"},
        headers=headers,
    )
    assert search_resp.status_code == 200
    assert len(recorded) == 1 and recorded[0][0] == "/v1/embeddings"
    embed_body = json.dumps(recorded[0][1], ensure_ascii=False)
    for secret in ("Anh Nam", "Bác Hoa", "a@example.org", "0912345678"):
        assert secret not in embed_body
    recorded.clear()

    # (3) /meals/estimate từ ảnh món ngoài kho không Ollama dùng embedding + vision API khi đồng ý.
    observed = json.loads(photo_observation("Món mẫu"))
    observed["items"][0]["ingredients"] = [
        {"name": "Cooked sample", "grams": 100, "min_grams": 70, "max_grams": 135},
    ]
    chat_responses.extend(
        [
            {"content": json.dumps(observed)},
            {"content": json.dumps({"items": [photo_decision("other", confidence="low")]})},
            {"content": '{"0":991201}'},
        ]
    )
    photo_headers = {**headers, "Content-Type": "image/png"}
    reviewed = await client.post("/meals/log/photo", headers=photo_headers, content=_png_bytes())
    assert reviewed.status_code == 200, reviewed.text
    review_body = reviewed.json()
    photo_address = {
        "photo_review_id": review_body["photo_review_id"],
        "photo_item_id": review_body["suggestions"][0]["photo"]["item_id"],
    }
    quoted = await client.post("/meals/estimate", headers=headers, json=photo_address)
    assert quoted.status_code == 200, quoted.text
    quote_body = quoted.json()
    assert quote_body["status"] == "review" and quote_body["item"]["calories"] == 200
    assert quote_body["item"]["estimate_error"] == {
        "percent": 65.0,
        "low_confidence": True,
        "min_kcal": 140,
        "max_kcal": 270,
    }
    assert any(path == "/v1/embeddings" for path, _ in recorded)
    assert [body["model"] for path, body in recorded if path == "/v1/chat/completions"] == [
        "api-vision",
        "api-vision",
        "api-vision",
    ]

    # (3) Chưa đồng ý / đã rút đồng ý → /meals/estimate từ ảnh trả manual và 0 gọi API ngoài.
    chat_responses.extend(
        [
            {"content": json.dumps(observed)},
            {"content": json.dumps({"items": [photo_decision("other", confidence="low")]})},
        ]
    )
    reviewed2 = await client.post(
        "/meals/log/photo", headers=photo_headers, content=_png_bytes(20, 16),
    )
    assert reviewed2.status_code == 200
    review2_body = reviewed2.json()
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": False})
    ).is_success
    recorded.clear()
    denied_quote = await client.post(
        "/meals/estimate",
        headers=headers,
        json={
            "photo_review_id": review2_body["photo_review_id"],
            "photo_item_id": review2_body["suggestions"][0]["photo"]["item_id"],
        },
    )
    assert denied_quote.status_code == 200 and denied_quote.json()["status"] == "manual"
    assert not recorded

    # (6) Rút đồng ý giữa bước 1 và bước 2 của /meals/log/photo → bước 2 không gửi HTTP ra ngoài.
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": True})
    ).is_success
    recorded.clear()

    # nnkienn: mô phỏng người dùng rút đồng ý ngay khi bước quan sát ảnh hoàn tất
    async def revoke_after_observe(_body):
        revoked = await client.put(
            prefs, headers=headers, json={"notice": notice, "allowed": False},
        )
        assert revoked.is_success
        return {"content": photo_observation("Trứng chiên")}

    chat_responses.append(revoke_after_observe)
    midflow = await client.post(
        "/meals/log/photo", headers=photo_headers, content=_png_bytes(24, 16),
    )
    assert midflow.status_code == 503
    assert len(recorded) == 1 and recorded[0][0] == "/v1/chat/completions"
