from unittest.mock import AsyncMock, Mock

import pytest

from app.application.coach import GuideClaim, guide_answer, supported_claim, write_guide
from app.application.training.exercise_graph import related_passages
from app.application.training.exercise_guidance import retrieve_guide
from app.application.training.exercise_retrieval import (
    ACCEPT_FROM,
    REJECT_BELOW,
    ExerciseRetriever,
    bm25,
    guide_passages,
    reciprocal_rank_fusion,
)
from app.config import FIXTURE_DIRECTORY
from app.domain.health.safety import has_urgent_signal
from app.domain.ports.llm import LLMUnavailable, ToolReply
from app.infrastructure.adapters.exercises.catalog import load_catalog
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.cli import eval_exercise_retrieval as evaluation

WALL_CLAIM = GuideClaim(
    id="wall-push-up:steps", evidence="Đặt hai tay vào tường chắc ngang ngực.",
    text="Bạn đặt hai tay ngang ngực lên tường nhé.",
)
WALL_REPLY = ToolReply('{"claims":[' + WALL_CLAIM.model_dump_json() + ']}')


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


# nnkienn: hai biên logit và số lượt sửa kể cả khi lần hai vẫn mơ hồ
@pytest.mark.anyio
@pytest.mark.parametrize(("scores", "accepted"), [
    ([ACCEPT_FROM], True), ([REJECT_BELOW - 0.01], False),
    ([REJECT_BELOW, ACCEPT_FROM], True), ([0, 0], False),
])
async def test_guide_crag_boundaries(scores, accepted):
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    rank = AsyncMock(side_effect=[[s, s] for s in scores])
    retriever = ExerciseRetriever(None, AsyncMock(score=rank))
    context = await retrieve_guide(retriever, catalog, "Chống đẩy tường thế nào?")
    assert bool(context.sources) == accepted
    assert len({call.args[0] for call in rank.await_args_list}) == len(scores)
    assert rank.await_count == len(scores)


# nnkienn: chặn khi một vế thiếu nguồn, khi hỏi sai bài hoặc thiếu ngữ cảnh
@pytest.mark.anyio
async def test_guide_crag_coverage():
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    rank = AsyncMock(side_effect=[[2, 2], [-5, -5], LLMUnavailable()])
    retriever = ExerciseRetriever(None, AsyncMock(score=rank))
    question = "So sánh chống đẩy tường và chống đẩy trên sàn"
    assert not (await retrieve_guide(retriever, catalog, question)).sources
    assert rank.await_count == 2
    assert not (await retrieve_guide(retriever, catalog, "Đau ngực khi tập")).sources
    assert not (await retrieve_guide(
        retriever, catalog, "Chống đẩy tường", "dead-bug",
    )).sources
    fallback = await retrieve_guide(retriever, catalog, "Lỗi khi chống đẩy tường?")
    assert not fallback.ranked and fallback.sources[0].id == "wall-push-up:mistake"
    assert rank.await_count == 3
    retriever = ExerciseRetriever(None)
    assert not (await retrieve_guide(retriever, catalog, "Tập thế nào?")).sources
    assert not (await retrieve_guide(retriever, catalog, "Chống đẩy tường mấy phút?")).sources
    assert (await retrieve_guide(retriever, catalog, "Tập thế nào?", "dead-bug")).sources
    both = await retrieve_guide(retriever, catalog, question)
    assert {p.id for p in both.sources} == {"wall-push-up:steps", "floor-push-up:steps"}


# nnkienn: buộc sửa sai nguồn, kiểm câu diễn giải và chấm độc lập với khớp mã
@pytest.mark.anyio
async def test_guide_crag_claims():
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    retriever = ExerciseRetriever(None, AsyncMock(score=AsyncMock(return_value=[3, 3])))
    question = "Chống đẩy tường làm sao?"
    context = await retrieve_guide(retriever, catalog, question)
    source, = context.sources
    model = FakeLLM(ToolReply(WALL_REPLY.text.replace(source.id, "fake:steps")), WALL_REPLY)
    assert await write_guide(context, question, model) == [WALL_CLAIM]
    assert len(model.calls) == 2 and "fake:steps" in model.calls[1].prompt
    judge = FakeLLM('{"supported":true}', '{"supported":false}')
    assert await evaluation.faithful(WALL_CLAIM, source, judge)
    unsupported = WALL_CLAIM.model_copy(update={"text": "Đặt tay trên đầu."})
    assert not await evaluation.faithful(unsupported, source, judge)
    assert await evaluation.faithful(unsupported, source, None) is None


# nnkienn: sửa riêng vế mơ hồ, không tự lấy đoạn chưa chấm khi lần tra lại lỗi
@pytest.mark.anyio
async def test_guide_two_sections_and_retry():
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    rank = AsyncMock(side_effect=[[3, 3], [0, 0], [2, 2], [0, 0], LLMUnavailable()])
    retriever = ExerciseRetriever(None, AsyncMock(score=rank))
    question = "Cách tập và lỗi khi chống đẩy tường?"
    context = await retrieve_guide(retriever, catalog, question)
    steps, mistake = context.sources
    assert (steps.id, mistake.id) == ("wall-push-up:steps", "wall-push-up:mistake")
    assert context.ranked and rank.await_count == 3
    assert rank.await_args_list[1].args[0] != rank.await_args_list[2].args[0]
    assert not (await retrieve_guide(retriever, catalog, "Chống đẩy tường?")).sources
    assert rank.await_count == 5
    claim = GuideClaim(id=mistake.id, evidence=mistake.text, text="Bạn nên võng lưng.")
    assert not supported_claim(claim, mistake)
    assert supported_claim(claim.model_copy(update={"text": "Bạn tránh võng lưng nhé."}), mistake)
    copied = GuideClaim(id=steps.id, evidence=steps.text, text=steps.text)
    assert not supported_claim(copied, steps)


# nnkienn: câu trả lời có tên, mục và mã đoạn, tôn trọng model báo thiếu căn cứ
@pytest.mark.anyio
async def test_guide_citation_and_abstention():
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    question = "Chống đẩy tường làm sao?"
    retriever = ExerciseRetriever(None, AsyncMock(score=AsyncMock(return_value=[2, 2])))
    context = await retrieve_guide(retriever, catalog, question)
    tools = Mock(on_progress=None, locale="vi")
    tools.guidance.guide_sources = AsyncMock(return_value=context)
    model = FakeLLM(WALL_REPLY, ToolReply('{"claims":[]}'))
    answer = await guide_answer(tools, question, False, model)
    assert answer.message == (
        "Chống đẩy vào tường · Cách tập — Bạn đặt hai tay ngang ngực lên tường nhé."
    )
    assert answer.sources == context.sources
    missing = await guide_answer(tools, question, False, model)
    assert missing.status == "insufficient" and not missing.sources
    assert len(model.calls) == 2


# nnkienn: đối chiếu tử và mẫu, kể cả một câu sai nguồn và một lần bộ chấm gián đoạn
@pytest.mark.anyio
async def test_guide_metrics(monkeypatch, capsys):
    catalog = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    question = "Chống đẩy tường làm sao?"
    monkeypatch.setattr(evaluation, "GOLDEN_V2", (
        (question, {"wall-push-up:steps", "wall-push-up:mistake"}),
        (question, set()),
    ))
    retriever = ExerciseRetriever(None, AsyncMock(score=AsyncMock(return_value=[2, 2])))
    model = FakeLLM(WALL_REPLY, WALL_REPLY)
    judge = FakeLLM('{"supported":true}', '{"supported":false}', LLMUnavailable())
    model.model = "fake"
    await evaluation.evaluate_guides(retriever, catalog, model, judge=judge)
    output = " ".join(capsys.readouterr().out.split())
    assert "context_precision 0.500 (1/2)" in output
    assert "context_recall 0.500 (1/2)" in output
    assert "faithfulness 0.000 (0/2)" in output
    assert "faithfulness_model 0.000 (0/2)" in output
    assert "answer_relevancy 1.000 (1/1)" in output
    assert "1 ý chưa chấm được" in output
