import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from PIL import Image

from app.application.coach import CoachTools, CoachTurn, coach_answer
from app.application.nutrition.meals import DishSelection
from app.config import FIXTURE_DIRECTORY
from app.domain.ports.llm import ToolReply
from app.presentation.cli.eval_ai import MAXIMUM, MINIMUM, gates
from app.presentation.cli.eval_coach import evaluate_coach
from app.presentation.cli.eval_meals import ACTOR, evaluate_text, preview_service
from app.presentation.cli.eval_metrics import errors, table
from app.presentation.cli.eval_photos import align_corrections, dataset_file, hits, import_cases


# nnkienn: sai số tương đối không dùng mẫu số 0, sai số tuyệt đối vẫn tính đủ
def test_eval_error_denominators():
    stats = errors([(100, 75), (200, None), (0, 10), (None, 20)])
    assert stats == {
        "n": 2, "missing": 2, "unlabeled": 1, "missing_prediction": 1, "zero_reference": 1,
        "ape_n": 1, "mae": 17.5, "bias": -7.5, "mdape_pct": 25, "p90_ape_pct": 25,
        "wape_pct": 35, "over_100_pct": 0,
    }


# nnkienn: cổng báo thiếu dữ liệu riêng với trượt và bảng giữ ô thiếu ở mỗi model
def test_eval_gates_keep_missing_separate():
    scores = MINIMUM | MAXIMUM | {"rag.ranked": 1, "e6.complete_set": 0, "coach.tools": 0}
    assert gates(scores) == (["coach.tools"], ["e6.complete_set"])
    assert "| accuracy | 1 | N/A |" in table({"Ollama": {"accuracy": 1}, "API": {}})


# nnkienn: một ứng viên trong ảnh không được tính là khớp hai món
def test_eval_matches_distinct_photo_items():
    assert hits(["a", "b"], [["a", "b"]]) == 1
    assert hits(["a", "b"], [["a", "b"], ["a"]]) == 2
    rice = DishSelection(dish_id="com-trang", size="medium", quantity=1, grams=120)
    eggs = DishSelection(dish_id="trung-luoc", size="medium", quantity=1, grams=100)
    assert align_corrections([["trung-luoc"], ["com-trang"]], [rice, eggs]) == (eggs, rice)


# nnkienn: giữ ảnh gốc và manifest cùng schema, từ chối ảnh trùng mà không ghi đè
def test_import_e6_binds_images_to_manifest(tmp_path: Path):
    image = tmp_path / "one.png"
    Image.new("RGB", (64, 64), "orange").save(image)
    csv_path = tmp_path / "e6.csv"
    csv_path.write_text("image,group,grams,kcal,dishes\none.png,single,100,,com-trang\n")
    assert import_cases(tmp_path, False) == 1
    manifest = tmp_path / "manifest.json"
    original = manifest.read_bytes()
    entry, = json.loads(original)
    assert entry["grams"] == 100 and entry["kcal"] is None and len(entry["digest"]) == 64
    assert image.read_bytes().startswith(b"\x89PNG")
    with pytest.raises(FileExistsError):
        import_cases(tmp_path, False)
    assert manifest.read_bytes() == original
    with csv_path.open("a") as source:
        source.write("one.png,single,120,,com-trang\n")
    with pytest.raises(ValueError, match="trùng ảnh"):
        import_cases(tmp_path, False)
    assert manifest.read_bytes() == original


# nnkienn: kiểm đường dẫn trước I/O, kể cả khi manifest chỉ đến dữ liệu riêng
def test_eval_rejects_unsafe_dataset_paths(tmp_path: Path):
    with pytest.raises(ValueError):
        dataset_file(tmp_path, "../escape.png")
    with pytest.raises(ValueError):
        dataset_file(FIXTURE_DIRECTORY.with_name("private"), "manifest.json")


# nnkienn: bộ đo chữ thật đọc kho và tạo nháp ngay cả khi không gọi model
@pytest.mark.anyio
async def test_eval_text_uses_production_preview():
    meals = preview_service(None, None, "unused")
    score = await evaluate_text(meals, None)
    assert score["n"] == 30
    assert score["kcal.unlabeled"] == 1 and score["kcal.n"] > 20
    assert score["f1"] >= .85


# nnkienn: bộ đo coach dùng cùng model chấm cố định và giữ đáp án số backend
@pytest.mark.anyio
async def test_eval_coach_keeps_judge_and_numeric_coverage_separate():
    model = AsyncMock()
    model.complete_tools.return_value = ToolReply(
        text="Mình nghe bạn. Mình bắt đầu với một việc nhỏ nha."
    )
    judge = AsyncMock()
    judge.complete_json.return_value = json.dumps(dict.fromkeys(
        ("warmth", "empathy", "brevity", "context", "next_step"), 2,
    ))
    scores = await evaluate_coach(model, judge)
    assert scores["tone"] == 10 and judge.complete_json.await_count == scores["tone_n"]
    assert scores["number_errors"] == 0 and scores["numbers_n"] >= 4
    model.complete_json.assert_not_awaited()


# nnkienn: câu khẩn cấp cũ không được chuyển đi khi chấm lượt tiếp theo
@pytest.mark.anyio
async def test_eval_does_not_send_urgent_history_to_model():
    model, backup = AsyncMock(), AsyncMock()
    model.complete_tools.return_value = ToolReply(text="Mình nghe bạn nè.")
    urgent = "Mình đang đau ngực khó thở."
    history = (CoachTurn(role="user", content=urgent),)
    tools = CoachTools(ACTOR, "Bạn nghe mình nói nha.", None, None, None, None, None, None)
    answer = await coach_answer(tools, history, model, backup, AsyncMock())
    assert answer.status == "answered"
    assert urgent not in str(model.complete_tools.await_args)
    assert not backup.mock_calls
