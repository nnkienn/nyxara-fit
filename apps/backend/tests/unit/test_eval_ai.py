import json
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from PIL import Image

from app.application.coach import CoachTools, CoachTurn, coach_answer
from app.application.nutrition.meals import DishSelection
from app.config import FIXTURE_DIRECTORY, Settings
from app.domain.ports.llm import LLMQuotaExceeded, LLMUnavailable, ToolReply
from app.presentation.cli import eval_ai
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


# nnkienn: tách chi phí API khỏi model chấm local và giữ chung hạn mức qua hai model
@pytest.mark.anyio
async def test_eval_backup_transport_and_budget(monkeypatch, tmp_path, capsys):
    key = "fixture-key-never-printed"
    settings = Settings(
        database_url="postgresql+psycopg://fit:fit@localhost/fit",
        redis_url="redis://localhost/0", auth_signing_key="fixture" * 8,
        llm_local_base_url="http://localhost:11434/v1", llm_chat_model="local-chat",
        llm_backup_base_url="https://example.test/v1", llm_backup_model="api-first",
        llm_backup_provider="local", llm_backup_api_key=key, llm_backup_daily_limit=3,
        ai_prices_per_million={"api-first": (1, 2), "api-next": (1, 2)},
        ai_image_input_tokens={"api-first": 4096, "api-next": 4096},
    )
    report = tmp_path / "report.md"
    monkeypatch.setattr(sys, "argv", [
        "eval_ai", "--root", str(tmp_path), "--backup", "--backup-model", "api-next",
        "--report", str(report),
    ])
    monkeypatch.setattr(eval_ai, "get_settings", lambda: settings)

    # nnkienn: bộ đếm bộ nhớ giả cho unit test eval_ai dùng chung hook ngân sách của backup_client
    class _MemoryLimiter:
        def __init__(self, _redis):
            self.calls = 0
            self.spent = 0

        async def reserve_backup_call(
            self, daily_limit, *, budget_nano=None, reserve_nano=0, budget_tz=None,
        ):
            if self.calls >= daily_limit:
                raise LLMQuotaExceeded
            if budget_nano is not None and self.spent + reserve_nano > budget_nano:
                raise LLMQuotaExceeded
            self.calls += 1
            self.spent += reserve_nano
            return "mem:budget", 0, reserve_nano

        async def reconcile_backup_budget(self, _key, delta_nano, _expires):
            self.spent = max(0, self.spent + delta_nano)

    # nnkienn: giả đóng kết nối Redis cho unit test không cần container Redis
    class _DummyRedis:
        @classmethod
        def from_url(cls, _url):
            return cls()

        async def aclose(self):
            return None

    monkeypatch.setattr(eval_ai, "Redis", _DummyRedis)
    monkeypatch.setattr(eval_ai, "RedisAuthLimiter", _MemoryLimiter)
    remote_models = []
    client_type = httpx.AsyncClient

    # nnkienn: giả đường truyền HTTP, dùng adapter thật để gửi schema, key và token
    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.host == "example.test":
            assert request.headers["Authorization"] == f"Bearer {key}"
            remote_models.append(json.loads(request.content)["model"])
        else:
            assert "Authorization" not in request.headers
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "{}"}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5},
        })

    # nnkienn: dùng client thật với transport giả cho cả Ollama và API
    def client(**kwargs):
        return client_type(transport=httpx.MockTransport(respond), **kwargs)

    # nnkienn: mỗi cột dùng adapter thật, giới hạn số lượt thăm dò để kiểm đúng hạn mức
    async def probe(settings, db, root, model, vision, embedder, reranker, judge, usage):
        await judge.complete_json("rubric", "câu giả")
        if model.provider == "backup":
            for _ in range(2):
                try:
                    await vision.complete_json("rubric", "ảnh công khai", image=b"fixture")
                except LLMUnavailable:
                    break
        return {}

    monkeypatch.setattr(httpx, "AsyncClient", client)
    monkeypatch.setattr(eval_ai, "evaluate", probe)
    assert await eval_ai.main() == 0
    assert remote_models == ["api-first", "api-first", "api-next"]
    markdown = report.read_text()
    assert "backup/local/api-first" in markdown and "backup/local/api-next" in markdown
    assert "| usage.usd | N/A | 4e-05 | 2e-05 |" in markdown
    assert "| local_support.unpriced | N/A | 1 | 1 |" in markdown
    logged = capsys.readouterr()
    assert logged.out == markdown and key not in markdown + logged.err


# nnkienn: API chỉ nhận bộ ảnh công khai, Ollama vẫn chạy đủ cả hai bộ
@pytest.mark.anyio
async def test_eval_photo_dataset_stays_local(monkeypatch, tmp_path):
    for name in ("nutrition5k", "photos"):
        folder = tmp_path / name
        folder.mkdir()
        (folder / "manifest.json").touch()
    photo_eval = AsyncMock(return_value={"n": 1, "negative_n": 0})
    monkeypatch.setattr(eval_ai, "evaluate_photos", photo_eval)
    for name in ("evaluate_text", "evaluate_coach", "evaluate_guides"):
        monkeypatch.setattr(eval_ai, name, AsyncMock(return_value={}))
    settings = Settings(
        database_url="postgresql+psycopg://fit:fit@localhost/fit",
        redis_url="redis://localhost/0", auth_signing_key="fixture" * 8,
    )
    for provider, expected in (("backup", [True]), ("local", [True, False])):
        photo_eval.reset_mock()
        vision = AsyncMock()
        vision.provider = provider
        scores = await eval_ai.evaluate(
            settings, None, tmp_path, None, vision, None, None, None, eval_ai.Usage(settings),
        )
        assert [call.kwargs["public"] for call in photo_eval.await_args_list] == expected
        assert ("e6.n" in scores) == (provider == "local")
