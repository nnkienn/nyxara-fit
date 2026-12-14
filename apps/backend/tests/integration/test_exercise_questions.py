
from unittest.mock import AsyncMock

import pytest

from app.application.coach import GuideClaim, write_guide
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
from app.presentation.cli.eval_exercise_retrieval import faithful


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
    claim = GuideClaim(id=source.id, evidence="Đặt hai tay vào tường chắc ngang ngực.",
                       text="Bạn đặt hai tay ngang ngực lên tường nhé.")
    valid = '{"claims":[' + claim.model_dump_json() + ']}'
    model = FakeLLM(ToolReply(valid.replace(source.id, "fake:steps")), ToolReply(valid))
    assert await write_guide(context, question, model) == [claim]
    assert len(model.calls) == 2 and "fake:steps" in model.calls[1].prompt
    judge = FakeLLM('{"supported":true}', '{"supported":false}')
    assert await faithful(claim, source, judge)
    unsupported = claim.model_copy(update={"text": "Đặt tay trên đầu."})
    assert not await faithful(unsupported, source, judge)
    assert not await faithful(unsupported, source, None)
