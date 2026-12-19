import json
from decimal import Decimal
from hashlib import sha256
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest
from pydantic import ValidationError

from app.application.coach import CoachMemory, CoachTools, CoachTurn, coach_answer, safe_history
from app.application.health.ai_preferences import AIBackup
from app.application.nutrition.food_search import FoodSearch
from app.config import Settings
from app.domain.auth.accounts import Actor
from app.domain.health.redaction import REDACTED, redact_identifiers, redact_messages
from app.domain.ports.llm import LLMUnavailable, ToolReply, ToolRequest
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.cli.eval_meals import ACTOR


# nnkienn: kho giả tối giản để kiểm AIBackup theo từng hồ sơ, rút đồng ý và lọc định danh
class _FakeConsentStore:
    # nnkienn: lưu trạng thái đồng ý (chung hoặc theo profile_id) và tên gia đình giả lập
    def __init__(
        self,
        *,
        allowed: bool | None = None,
        names: tuple[str, ...] = (),
        by_profile: dict[UUID, tuple[bool | None, tuple[str, ...]]] | None = None,
    ) -> None:
        self.allowed = allowed
        self.names = names
        self.by_profile = by_profile

    # nnkienn: kiểm đồng ý đúng hồ sơ và trả tên gia đình trong kịch bản test không cần Postgres
    async def ai_consent_names(self, profile_id: UUID, notice: str) -> tuple[str, ...] | None:
        if self.by_profile is not None:
            allowed, names = self.by_profile.get(profile_id, (None, ()))
            return names if allowed is True else None
        return self.names if self.allowed is True else None


# nnkienn: embedder giả ghi lại chuỗi thực gửi ra API ngoài
class _SpyEmbedder:
    provider = "backup"
    model = "api-embed"

    # nnkienn: khởi tạo danh sách payload đã nhận
    def __init__(self) -> None:
        self.inputs: list[list[str]] = []

    # nnkienn: trả vector cố định và lưu đúng chuỗi đầu vào
    async def embed(self, texts: list[str]) -> list[list[float]]:
        self.inputs.append(list(texts))
        return [[1.0, 0.0, 0.0] for _ in texts]


# nnkienn: lọc email, SĐT, tên hồ sơ và tên người nhà mà giữ nguyên số đo, ngày giờ và từ thường
def test_redact_identifiers_removes_pii_and_preserves_measurements():
    sample = (
        "Mình là Anh Nam, mẹ là Bác Hoa (bac hoa), email nam.dev+1@example.co.vn, "
        "gọi 0912-345-678 hoặc +84 909 111 222. Hôm nay ăn 1500 kcal, 2000 ml nước, "
        "cân 65.5 kg ngày 2026-12-19, 3 lần tập và canh nấm 5 năm. Khẩn cấp gọi 115. "
        "ID 550e8400-e29b-41d4-a716-012345678901."
    )
    cleaned = redact_identifiers(sample, ("Anh Nam", "Bác Hoa", "An", "Lan", "Nam"))
    for secret in (
        "Anh Nam",
        "Bác Hoa",
        "bac hoa",
        "nam.dev+1@example.co.vn",
        "0912-345-678",
        "+84 909 111 222",
    ):
        assert secret not in cleaned
    for kept in (
        "1500 kcal",
        "2000 ml",
        "65.5 kg",
        "2026-12-19",
        "3 lần",
        "ăn",
        "nấm",
        "5 năm",
        "115",
        "550e8400-e29b-41d4-a716-012345678901",
    ):
        assert kept in cleaned
    assert REDACTED in cleaned


# nnkienn: hồi quy toàn bộ các ca lọt/ăn nhầm đã phát hiện ở vòng rà 1, 2 và 3
def test_redact_identifiers_regression_cases():
    catalog_dishes = ("Bún bò Huế", "Phở bò", "Cơm tấm")
    # Email có dấu chấm cuối câu
    assert redact_identifiers("mail a@example.org.") == f"mail {REDACTED}."
    # SĐT dính chữ, theo sau dấu hai chấm, số đo, ngày giờ và mọi kiểu tách nhóm VN/quốc tế
    assert redact_identifiers("SĐT0912345678") == f"SĐT{REDACTED}"
    assert redact_identifiers("0912345678: gọi") == f"{REDACTED}: gọi"
    assert redact_identifiers("0912345678 12 kg") == f"{REDACTED} 12 kg"
    assert redact_identifiers("0912345678 01-12-2026 08:00") == f"{REDACTED} 01-12-2026 08:00"
    assert redact_identifiers("0901234567 08:00") == f"{REDACTED} 08:00"
    assert redact_identifiers("0912 34 56 78") == REDACTED
    assert redact_identifiers("091 234 56 78") == REDACTED
    assert redact_identifiers("(+84) 912 345 678") == REDACTED
    assert redact_identifiers("(+84) 912 345 678 12 kg") == f"{REDACTED} 12 kg"
    assert (
        redact_identifiers("+84 912 345 678 01-12-2026 08:00")
        == f"{REDACTED} 01-12-2026 08:00"
    )
    assert redact_identifiers("+1 (415) 555-2671") == REDACTED
    assert redact_identifiers("+1 415 555 2671 12 kg") == f"{REDACTED} 12 kg"
    # Ngày giờ đứng riêng không bị ăn nhầm thành SĐT
    assert redact_identifiers("01-12-2026 08:00") == "01-12-2026 08:00"
    assert redact_identifiers("2026-12-19 08:30") == "2026-12-19 08:30"
    # SĐT dạng số và chuỗi 9 chữ số trong JSON; mã số id ngắn hơn SĐT được giữ, SĐT vẫn bị ẩn
    assert json.loads(redact_identifiers('{"phone":84912345678}')) == {"phone": REDACTED}
    assert json.loads(redact_identifiers('{"phone":"912345678"}')) == {"phone": REDACTED}
    assert json.loads(redact_identifiers('{"id":123456789}')) == {"id": 123456789}
    assert json.loads(redact_identifiers('{"id":84912345678}')) == {"id": REDACTED}
    # Giá trị câu chữ ở bất kỳ khoá nào và khoá JSON chứa định danh đều phải lọc
    assert json.loads(
        redact_identifiers('{"source":"Lan 0912345678"}', ("Lan",))
    ) == {"source": f"{REDACTED} {REDACTED}"}
    assert json.loads(
        redact_identifiers('{"id":"Lan 0912345678"}', ("Lan",))
    ) == {"id": f"{REDACTED} {REDACTED}"}
    assert json.loads(
        redact_identifiers('{"Lan a@b.org":"abc"}', ("Lan",))
    ) == {f"{REDACTED} {REDACTED}": "abc"}
    # Tên một từ có viết hoa (Lan, LAN) bị lọc; chữ thường chỉ lọc khi đứng sau từ gọi tên
    # ("mình là lan", "tên là linh"), còn từ thường (hoa quả, nam giới) giữ nguyên
    assert redact_identifiers("hoa quả và nam giới", ("Hoa", "Nam")) == "hoa quả và nam giới"
    assert redact_identifiers("mình là lan, LAN", ("Lan",)) == f"mình là {REDACTED}, {REDACTED}"
    # Câu Codex tái hiện ở 05-chat-ai.md §15.2: tên viết thường, tên thiếu dấu, SĐT hai khoảng trắng
    assert (
        redact_identifiers("mình tên là linh, mẹ là Hanh, sđt 0912  345 678", ("Linh", "Hạnh"))
        == f"mình tên là {REDACTED}, mẹ là {REDACTED}, sđt {REDACTED}"
    )
    assert redact_identifiers("0912 - 345 - 678 rồi đi bộ 30 phút") == (
        f"{REDACTED} rồi đi bộ 30 phút"
    )
    # Từ khác dấu với tên (Hành tây so với Hạnh) không bị lọc nhầm
    assert redact_identifiers("Hành tây xào", ("Hạnh",)) == "Hành tây xào"
    assert (
        redact_identifiers("ăn bún cùng Lan", ("Lan",), protected_phrases=catalog_dishes)
        == f"ăn bún cùng {REDACTED}"
    )
    # Bảo vệ cụm tên món khớp đầy đủ từ kho món, không dùng danh sách ngoại lệ từ đứng trước
    assert (
        redact_identifiers("bún bò Huế", ("Huế",), protected_phrases=catalog_dishes)
        == "bún bò Huế"
    )
    assert (
        redact_identifiers(
            "Mình là Huế, vừa ăn bún bò Huế", ("Huế",), protected_phrases=catalog_dishes,
        )
        == f"Mình là {REDACTED}, vừa ăn bún bò Huế"
    )
    assert (
        redact_identifiers("Hoa ăn phở và Nam cân 65 kg", ("Hoa", "Nam"))
        == f"{REDACTED} ăn phở và {REDACTED} cân 65 kg"
    )
    # Mã nghiệp vụ đúng dạng slug/UUID/số ngắn ở khoá mã (id, *_id, slug, code) không bị phá vỡ
    catalog = json.dumps(
        {
            "id": "wall-push-up:steps",
            "dish_id": "bun-bo-hue",
            "food_id": "pho-bo",
            "slug": "bun-bo-hue",
            "slot": 0,
            "fdc_id": 991001,
            "question": "Chào Slot, email test@example.org. Gọi SĐT0900000000",
        },
        ensure_ascii=False,
    )
    parsed = json.loads(
        redact_identifiers(
            catalog, ("Bo", "Pho", "Wall", "Slot"), protected_phrases=catalog_dishes,
        )
    )
    assert parsed["id"] == "wall-push-up:steps"
    assert parsed["dish_id"] == "bun-bo-hue"
    assert parsed["food_id"] == "pho-bo"
    assert parsed["slug"] == "bun-bo-hue"
    assert parsed["slot"] == 0
    assert parsed["fdc_id"] == 991001
    assert "test@example.org" not in parsed["question"]
    assert "0900000000" not in parsed["question"]
    assert "Slot" not in parsed["question"]


# nnkienn: lọc cả danh sách tin nhắn mà không làm thay đổi dữ liệu gốc của caller
def test_redact_messages_handles_text_parts_and_tool_calls():
    original = [
        {"role": "system", "content": "Bối cảnh: Chị Lan và Anh Nam"},
        {"role": "user", "content": [{"type": "text", "text": "Số mình SĐT0987654321"}]},
        {
            "role": "assistant",
            "content": "ok",
            "tool_calls": [{"function": {"name": "x", "arguments": '{"note":"lan@example.org"}'}}],
        },
    ]
    cleaned = redact_messages(original, ("Chị Lan", "Anh Nam"))
    assert "Chị Lan" in original[0]["content"]
    dumped = json.dumps(cleaned, ensure_ascii=False)
    for secret in ("Chị Lan", "Anh Nam", "0987654321", "lan@example.org"):
        assert secret not in dumped


# nnkienn: cấu hình LLM_BACKUP_VISION_MODEL và phiên bản thông báo v3 trong ai_backup_notice
def test_backup_vision_model_settings_and_v3_notice():
    base = dict(database_url="db", redis_url="redis", auth_signing_key="x" * 32)
    backup = dict(
        llm_backup_base_url="https://example.invalid/v1",
        llm_backup_model="chat-api",
        llm_backup_provider="Hãng mẫu",
        llm_backup_api_key="test-key",
        llm_backup_daily_limit=10,
        ai_prices_per_million={
            "chat-api": (Decimal("0.15"), Decimal("0.60")),
            "vision-api": (Decimal("0.15"), Decimal("0.60")),
        },
        ai_image_input_tokens={"vision-api": 4096},
    )
    valid = Settings(**base, **backup, llm_backup_vision_model="vision-api")
    assert valid.llm_backup_vision_model == "vision-api"
    expected_v3 = sha256(
        b"fit-ai-backup-v3\nH\xc3\xa3ng m\xe1\xba\xabu\nhttps://example.invalid/v1"
    ).hexdigest()
    assert valid.ai_backup_notice == expected_v3
    with pytest.raises(ValidationError, match="LLM_BACKUP_BASE_URL"):
        Settings(**base, llm_backup_vision_model="vision-api")
    with pytest.raises(ValidationError, match="LLM_BACKUP_VISION_MODEL"):
        Settings(**base, **backup, llm_backup_vision_model=" vision-api ")


# nnkienn: lọc lượt khẩn cấp và câu trả lời ngay sau nó khỏi lịch sử gửi model
def test_safe_history_strips_urgent_turns_and_followup_reply():
    turns = (
        CoachTurn(role="user", content="Hôm nay mình ăn phở"),
        CoachTurn(role="assistant", content="Bạn ăn mấy tô?"),
        CoachTurn(role="user", content="Mình đang đau ngực quá"),
        CoachTurn(role="assistant", content="Bạn dừng tập ngay và đi cấp cứu."),
        CoachTurn(role="user", content="Nay tập gì?"),
    )
    filtered = safe_history(turns)
    contents = [item["content"] for item in filtered]
    assert contents == ["Hôm nay mình ăn phở", "Bạn ăn mấy tô?", "Nay tập gì?"]


# nnkienn: embedding ngoài gắn trực tiếp quyền từng hồ sơ, không dùng trạng thái ngầm chéo hồ sơ
@pytest.mark.anyio
async def test_backup_embedding_is_profile_bound_and_redacts_pii():
    other_actor = Actor(uuid4(), uuid4(), uuid4(), True, frozenset(), True)
    store = _FakeConsentStore(
        by_profile={
            ACTOR.profile_id: (True, ("Anh Nam", "Bác Hoa")),
            other_actor.profile_id: (False, ("Chị Lan",)),
        }
    )
    backup = AIBackup(
        store, FakeLLM(), "Hãng mẫu", "notice-1", protected_phrases=("Phở bò", "Bún bò Huế"),
    )
    embedder = _SpyEmbedder()
    search = FoodSearch({"pho-bo": ("Phở bò",)}, embedder, external_embedder=True)

    # Không truyền backup_embedder → bị chặn dù hồ sơ A đã đồng ý.
    with pytest.raises(LLMUnavailable):
        await search.embed_query("phở bò", allow_backup=True)
    assert not embedder.inputs

    # Hồ sơ A đã đồng ý → nhận embedder gắn trực tiếp với A và lọc sạch PII.
    embedder_a = await backup.embedder_for(ACTOR, ACTOR.profile_id, embedder)
    assert embedder_a is not None
    await search.embed_query(
        "phở Anh Nam Bác Hoa a@example.org. SĐT0912345678",
        allow_backup=True,
        backup_embedder=embedder_a,
    )
    assert len(embedder.inputs) == 1
    sent = embedder.inputs[0][0]
    for secret in ("Anh Nam", "Bác Hoa", "a@example.org", "0912345678"):
        assert secret not in sent
    assert "phở" in sent

    # Hồ sơ B bị từ chối → không thể nhận embedder hay kế thừa quyền của hồ sơ A.
    embedder_b = await backup.embedder_for(other_actor, other_actor.profile_id, embedder)
    assert embedder_b is None
    with pytest.raises(LLMUnavailable):
        await search.embed_query("bún bò", allow_backup=True, backup_embedder=embedder_b)
    assert len(embedder.inputs) == 1

    # Rút đồng ý của A → lượt tiếp theo trên embedder_a bị chặn trước khi gọi ngoài.
    store.by_profile[ACTOR.profile_id] = (False, ("Anh Nam", "Bác Hoa"))
    with pytest.raises(LLMUnavailable):
        await search.embed_query("bún bò", allow_backup=True, backup_embedder=embedder_a)
    assert len(embedder.inputs) == 1


# nnkienn: không Ollama — coach dùng API khi đã đồng ý, lọc định danh và không gửi khi chưa đồng ý
@pytest.mark.anyio
async def test_coach_api_primary_consent_redaction_and_urgent():
    daily = SimpleNamespace(
        consumed_calories=500,
        calorie_target=2000,
        remaining_calories=1500,
        remaining_macros=SimpleNamespace(protein_g=60.0),
    )
    meals = SimpleNamespace(today=AsyncMock(return_value=daily))

    # (b) Chưa đồng ý: 0 request ra API ngoài, câu rõ ràng vẫn trả lời bằng luồng không LLM.
    denied_llm = FakeLLM(ToolReply("không được gọi", ()))
    denied_backup = AIBackup(_FakeConsentStore(allowed=None), denied_llm, "Hãng mẫu", "notice-1")
    tools_explicit = CoachTools(
        ACTOR, "Hôm nay còn bao nhiêu calo?", None, None, None, meals, None, None,
    )
    explicit_reply = await coach_answer(tools_explicit, (), None, denied_backup, AsyncMock())
    assert explicit_reply.status == "answered" and "1500 kcal" in explicit_reply.message
    assert not denied_llm.calls

    tools_open = CoachTools(
        ACTOR, "hôm nay tình hình của mình ổn chưa nhỉ", None, None, None, meals, None, None,
    )
    open_reply = await coach_answer(tools_open, (), None, denied_backup, AsyncMock())
    assert open_reply.status == "insufficient" and not denied_llm.calls

    # (d) Câu khẩn cấp: chặn trước hạn mức và model.
    limit_mock = AsyncMock()
    allowed_llm = FakeLLM(
        ToolReply(None, (ToolRequest("c1", "nutrition_today", "{}"),)),
        ToolReply("Mình xem calo hôm nay giúp bạn nhé.", ()),
    )
    allowed_backup = AIBackup(
        _FakeConsentStore(allowed=True, names=("Anh Nam", "Bác Hoa")),
        allowed_llm,
        "Hãng mẫu",
        "notice-1",
    )
    tools_urgent = CoachTools(
        ACTOR, "Mình đang đau ngực khó thở quá", None, None, None, meals, None, None,
    )
    urgent_reply = await coach_answer(tools_urgent, (), None, allowed_backup, limit_mock)
    assert urgent_reply.status == "urgent" and "115" in urgent_reply.message
    assert not limit_mock.await_count and not allowed_llm.calls

    # (a) + (c) Không Ollama + đã đồng ý: gọi công cụ + câu mở, 0 PII và 0 lịch sử khẩn cấp.
    memory = CoachMemory(summary=("urgent/đau ngực", "nutrition/answered"))
    history = (
        CoachTurn(role="user", content="Mình vừa ngất xỉu lúc sáng"),
        CoachTurn(role="assistant", content="Bạn dừng tập và đi kiểm tra ngay."),
        CoachTurn(role="user", content="Bác Hoa gửi email hoa@example.org. SĐT0900111222"),
    )
    tools_ok = CoachTools(
        ACTOR,
        "Anh Nam (nam@example.org., 0912 345 678) hỏi hôm nay tình hình ổn chưa",
        None,
        None,
        None,
        meals,
        None,
        None,
        memory=memory,
    )
    reply = await coach_answer(tools_ok, history, None, allowed_backup, AsyncMock())
    assert reply.status == "answered"
    assert reply.results[0].tool == "nutrition"
    assert "Mình xem calo hôm nay giúp bạn nhé." in reply.message
    assert len(allowed_llm.calls) == 2
    sent = "\n".join(call.system + "\n" + call.prompt for call in allowed_llm.calls)
    for forbidden in (
        "Anh Nam",
        "Bác Hoa",
        "nam@example.org",
        "hoa@example.org",
        "0912 345 678",
        "0900111222",
        "ngất xỉu",
        "đau ngực",
    ):
        assert forbidden not in sent


# nnkienn: lời model chứa tín hiệu khẩn cấp không được đưa vào retry, và rút đồng ý chặn lượt retry
@pytest.mark.anyio
async def test_coach_urgent_reply_never_retries_and_midflow_revoke_blocks_retry():
    store = _FakeConsentStore(allowed=True)
    # (5) Reply chứa tín hiệu khẩn cấp + số bịa → không retry ra model.
    urgent_model = FakeLLM(ToolReply("Đau ngực 12345 kcal", ()))
    backup = AIBackup(store, urgent_model, "Hãng mẫu", "notice-1")
    tools = CoachTools(ACTOR, "Gà kho sao cho nhẹ?", None, None, None, None, None, None)
    reply = await coach_answer(tools, (), None, backup, AsyncMock())
    assert reply.status == "insufficient" and len(urgent_model.calls) == 1

    # nnkienn: mô phỏng người dùng rút đồng ý ngay khi lượt gọi đầu tiên kết thúc
    def revoke_on_first_call(_call):
        store.allowed = False
        return ToolReply("Gà kho chỉ 180 kcal.", ())

    revoked_model = FakeLLM(revoke_on_first_call)
    backup_revoke = AIBackup(store, revoked_model, "Hãng mẫu", "notice-1")
    tools_revoke = CoachTools(ACTOR, "Gà kho sao cho nhẹ?", None, None, None, None, None, None)
    after = await coach_answer(tools_revoke, (), None, backup_revoke, AsyncMock())
    assert after.status == "insufficient" and len(revoked_model.calls) == 1
