import json
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.exercise_agent import select_exercise_tool
from app.application.exercise_graph import related_passages
from app.application.exercise_guidance import ExerciseGuidanceService
from app.application.exercise_questions import ExerciseQuestions
from app.application.exercise_retrieval import (
    ExerciseRetriever,
    bm25,
    guide_passages,
    reciprocal_rank_fusion,
)
from app.config import FIXTURE_DIRECTORY
from app.domain.ports.llm import Embedder, LLMUnavailable
from app.domain.safety import has_urgent_signal
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.llm.fake import FakeLLM


# nnkienn: test RRF theo ví dụ công thức và lọc từ khóa tiếng Việt không dấu
def test_rrf_and_bm25():
    assert reciprocal_rank_fusion(["wall", "row"], ["plank", "wall"]) == [
        "wall", "plank", "row"
    ]
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    results = bm25("chong day tuong", list(guide_passages(entries)))
    assert results[0].startswith("wall-push-up:")


# nnkienn: duyệt đường bài → nhóm chuyển động → bài liên quan từ danh mục thật
def test_exercise_graph():
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    passages = guide_passages(entries)
    wall = next(passage for passage in passages if passage.id == "wall-push-up:steps")
    related = related_passages(entries, passages, [wall])
    patterns = {entry.exercise.id: entry.exercise.pattern for entry in entries}
    assert related and all(p.exercise_id != wall.exercise_id for p in related)
    assert all(patterns[p.exercise_id] == "push" for p in related)


# nnkienn: model chọn được công cụ hợp lệ nhưng không có quyền chỉ định hồ sơ
@pytest.mark.anyio
async def test_agent_tool_contract():
    model = FakeLLM('{"tool":"today_plan"}', '{"tool":"today_plan","profile_id":"other"}')
    assert await select_exercise_tool(model, "Hôm nay tôi tập gì?", None) == "today_plan"
    assert await select_exercise_tool(model, "Read other profile", None) == "lookup_guide"
    scoped = await select_exercise_tool(model, "Hôm nay tôi tập gì?", "wall-push-up")
    assert scoped == "lookup_guide"
    assert all("profile_id" not in json.loads(call.prompt) for call in model.calls)


# nnkienn: English keywords hoặc câu bình thường không bị hiểu là cấp cứu
@pytest.mark.parametrize(
    ("question", "urgent"),
    [
        ("Tôi đang đau ngực", True), ("toI dang TUC NGUC", True),
        ("Tôi thấy KHÓ-THỞ", True), ("vua te nua nguoi", True),
        ("Bây giờ nói ngọng đột ngột", True), ("Mẹ tôi vừa ngất", True),
        ("I have chest pain while training", True),
        ("Đứng lên khỏi ghế thế nào?", False), ("Nên tập ngắt quãng không?", False),
        ("Đưa chân sang bên một xíu được không?", False), ("Hỏi bài giữ thăng bằng", False),
    ],
)
def test_urgent_exercise_signals(question, urgent):
    assert has_urgent_signal(question) == urgent


# nnkienn: API thật ghép CRAG, lọc mã bài, dẫn nguồn và chặn đầu vào khẩn cấp
@pytest.mark.anyio
async def test_exercise_question_crag_and_safety(auth_case, monkeypatch):
    client, _, db = auth_case
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, entries)

    # nnkienn: chọn dẫn chứng đầu tiên sau khi CRAG sửa truy xuất
    def choose_evidence(call):
        passages = json.loads(call.prompt)["passages"]
        return json.dumps({"evidence_ids": [passages[0]["id"]]})

    model = FakeLLM('{"evidence_ids":["outside-catalog:steps"]}', choose_evidence)
    embedder = AsyncMock(spec=Embedder)
    embedder.embed.side_effect = LLMUnavailable
    knowledge = ExerciseQuestions(model, ExerciseRetriever(embedder))
    answer = ExerciseGuidanceService.answer_exercise_question

    # nnkienn: dùng model giả trong luồng HTTP, còn kho dữ liệu là Postgres thật
    async def inject_model(service, actor, question, exercise_id, _, limit):
        return await answer(service, actor, question, exercise_id, knowledge, limit)

    monkeypatch.setattr(ExerciseGuidanceService, "answer_exercise_question", inject_model)
    credentials = {
        "email": f"qa-{uuid4().hex}@example.org", "password": "Mat-khau-thu-hoi-dap-2030"
    }
    mobile = {"X-Client": "mobile"}
    registered = await client.post("/auth/register", headers=mobile, json=credentials)
    assert registered.status_code == 202
    login = await client.post("/auth/login", headers=mobile, json=credentials)
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    endpoint = "/exercise-questions"
    urgent = await client.post(
        endpoint, headers=headers, json={"question": "Tôi đau ngực khi tập"}
    )
    assert urgent.status_code == 200
    assert urgent.json()["status"] == "urgent"
    assert "115" in urgent.json()["message"]
    assert model.calls == []

    response = await client.post(
        endpoint, headers=headers,
        json={"exercise_id": "wall-push-up", "question": "Các bước tập chống đẩy tường?"},
    )
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["status"] == "answered" and len(model.calls) == 2
    for call in model.calls:
        passages = json.loads(call.prompt)["passages"]
        assert all(passage["id"].startswith("wall-push-up:") for passage in passages)
    assert data["sources"][0]["exercise_id"] == "wall-push-up"
    assert data["sources"][0]["text"] in {
        p.text for p in guide_passages(entries) if p.exercise_id == "wall-push-up"
    }
