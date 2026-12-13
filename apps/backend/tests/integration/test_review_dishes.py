import json
import shutil
import sys
from copy import deepcopy
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.meals.catalog import load_dishes, load_foods
from app.presentation.cli import review_dishes
from app.presentation.cli.seed_usda import seed


# nnkienn: dựng ba món giả trên bản sao, không thay tệp kho thật
@pytest.fixture
def catalog(tmp_path, monkeypatch):
    for name in ("foods.json", "food_portions.json", "dishes.json"):
        shutil.copyfile(FIXTURE_DIRECTORY / name, tmp_path / name)
    dishes = json.loads((tmp_path / "dishes.json").read_bytes())
    egg = next(row for row in dishes if row["id"] == "trung-chien")
    rows = [
        dict(deepcopy(egg), id=f"test-{i}", name_vi=f"Món thử {i}", aliases=[f"thu {i}"],
             review={"status": "draft", "reviewer_note": ""})
        for i in range(3)
    ]
    path = tmp_path / "dish_drafts.json"
    path.write_text(json.dumps(rows))
    monkeypatch.setattr(review_dishes, "FIXTURE_DIRECTORY", tmp_path)
    monkeypatch.setattr(sys, "argv", ["review_dishes", "--promote"])
    return path, rows


# nnkienn: báo cả mã thiếu trong tuỳ chọn và chặn ghi khi lỗi schema hay trùng mã
@pytest.mark.parametrize("invalid", ["ingredient", "option", "duplicate", "status", "range"])
def test_invalid_draft(catalog, invalid, capsys):
    path, rows = catalog
    live = path.with_name("dishes.json")
    before = live.read_bytes()
    rows[0]["review"]["status"] = "approved"
    if invalid == "ingredient":
        rows[1]["ingredients"][0]["food_id"] = "missing"
    elif invalid == "option":
        rows[1]["options"][0]["ingredients"][0]["food_id"] = "missing"
    elif invalid == "duplicate":
        rows[1]["id"] = "trung-chien"
    elif invalid == "status":
        rows[1]["review"]["status"] = "yes"
    else:
        rows[1]["reference_kcal_range"] = [200, 100]
    path.write_text(json.dumps(rows))
    with pytest.raises(SystemExit, match="2"):
        review_dishes.main()
    if invalid in {"ingredient", "option"}:
        assert "food_id missing" in capsys.readouterr().err
    assert live.read_bytes() == before and json.loads(path.read_bytes()) == rows


# nnkienn: đối chiếu số theo từng khẩu phần và tên trùng sau khi bỏ dấu
def test_review_warnings(catalog, monkeypatch, capsys):
    path, rows = catalog
    rows[0].update(aliases=["TRỨNG RÁN", "com trang", "THỬ 2"],
                   reference_kcal_range=[100, 130])
    rows[0]["portions"].append({"unit": "đĩa", "grams": 110})
    path.write_text(json.dumps(rows))
    monkeypatch.setattr(sys, "argv", ["review_dishes"])
    review_dishes.main()
    table = capsys.readouterr().out
    assert "1 cái (55 g) | 116 | 6.3 | 9.76 | 0.36" in table
    assert "1 đĩa (110 g) | 231" in table
    assert table.count("ngoài khoảng") == 1
    for key in ("trung-chien", "com-trang", "test-2"):
        assert f"với {key}" in table


# nnkienn: giữ thứ tự hai tệp, chỉ chuyển các món người duyệt đã đánh dấu
def test_promote(catalog):
    path, rows = catalog
    live = path.with_name("dishes.json")
    original = json.loads(live.read_bytes())
    for i in (0, 2):
        rows[i]["review"]["status"] = "approved"
        rows[i]["reference_kcal_range"] = [100, 130]
    path.write_text(json.dumps(rows))
    review_dishes.main()
    review_dishes.main()
    output = json.loads(live.read_bytes())
    assert output[:-2] == original
    assert [row["id"] for row in output[-2:]] == ["test-0", "test-2"]
    assert all("review" not in row and "reference_kcal_range" not in row for row in output)
    assert json.loads(path.read_bytes()) == [rows[1]]


# nnkienn: nạp kho thật trong giao dịch rollback, từ chối nháp kể cả nếu đặt sai tệp
@pytest.mark.anyio
async def test_catalog_excludes_drafts_and_loads_usda(catalog, auth_case):
    path, rows = catalog
    client, _, connection = auth_case
    state = client._transport.app.state
    assert set(state.fixture_dishes).isdisjoint(
        row["id"] for row in json.loads((FIXTURE_DIRECTORY / path.name).read_bytes())
    )
    foods = load_foods(path.with_name("foods.json"), path.with_name("food_portions.json"))
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db:
        with pytest.raises(ValidationError, match="review"):
            await load_dishes(db, path, foods)
        dish = rows[0]
        del dish["review"]
        dish["options"][0]["ingredients"] = [{"food_id": "usda-991002", "grams": 20}]
        live = path.with_name("dishes.json")
        live.write_text(json.dumps([dish]))
        with pytest.raises(ValueError, match="usda-991002"):
            await load_dishes(db, live, foods)
        embedder = AsyncMock()
        embedder.embed.return_value = [[1.0, 0.0]]
        await seed(db, [dict(fdc_id=991002, name="Test", release="fixture", kcal=100,
                             protein_g=3, fat_g=4, carb_g=13)], embedder, "test")
        assert list(await load_dishes(db, live, foods)) == ["test-0"]
        assert foods["usda-991002"].label.kcal == 100
