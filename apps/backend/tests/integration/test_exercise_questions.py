
import pytest

from app.application.training.exercise_graph import related_passages
from app.application.training.exercise_retrieval import (
    bm25,
    guide_passages,
    reciprocal_rank_fusion,
)
from app.config import FIXTURE_DIRECTORY
from app.domain.health.safety import has_urgent_signal
from app.infrastructure.adapters.exercises.catalog import load_catalog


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
