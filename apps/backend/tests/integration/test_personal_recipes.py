from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from test_meals import MANUAL, prepare_health, sign_in

from app.infrastructure.adapters.llm.fake import FakeLLM
from app.infrastructure.adapters.meals.models import personal_recipe_items, personal_recipes

RICE = {"ref": {"food_id": "com-trang"}, "amount": 100}
RECIPE = {"name": "Phở bò", "servings": 2, "items": [RICE]}


# nnkienn: kiểm nhãn thiếu chất, không làm tròn từng phần trước khi nhân và tách hồ sơ
@pytest.mark.anyio
async def test_personal_recipe(auth_case):
    client, mail, db = auth_case
    profile, owner = await sign_in(client, mail)
    other_id, other = await sign_in(client, mail)
    await prepare_health(client, profile, owner)
    await prepare_health(client, other_id, other)
    meal = (await client.post("/meals/drafts", headers=owner, json={
        "items": [{**MANUAL, "amount": 100, "reference_macros": {"protein_g": 0}},
                  {"source": "catalog", "food_id": "com-trang", "amount": 100}],
    })).json()
    source = {"name": "Bữa nhà", "servings": 2, "meal_id": meal["id"]}
    search = "/recipes/ingredients?q=nhan+mau"
    assert not (await client.get(search, headers=owner)).json()
    assert (await client.post("/recipes", headers=owner, json=source)).is_error
    url = f"/meals/{meal['id']}"
    assert (await client.put(url + "/confirmation", headers=owner)).status_code == 200
    assert (await client.post("/recipes", headers=other, json=source)).status_code == 404
    copy = (await client.post("/recipes", headers=owner, json=source)).json()
    assert [part["amount"] for part in copy["items"]] == [100, 100]
    label, = (await client.get(search, headers=owner)).json()
    assert not (await client.get(search, headers=other)).json()
    rice = (await client.get("/recipes/ingredients?q=com+trang", headers=owner)).json()
    assert any(part["ref"] == RICE["ref"] for part in rice)
    data = {**RECIPE, "items": [RICE, {"ref": label["ref"], "amount": 100}]}
    assert (await client.post("/recipes", headers=other, json=data)).status_code == 404
    created = await client.post("/recipes", headers=owner, json=data)
    assert created.status_code == 201, created.text
    recipe = created.json()
    assert recipe["serving"] == copy["serving"] | {
        "food": copy["serving"]["food"] | {"name": recipe["name"], "recipe_id": recipe["id"]},
    }
    assert recipe["serving"]["calories"] == 116
    assert recipe["serving"]["macros"] == {"protein_g": 1.35, "fat_g": None, "carb_g": None}
    key = recipe["id"]
    path = f"/recipes/{key}"
    assert not (await client.get("/recipes", headers=other)).json()
    assert recipe in (await client.get("/recipes", headers=owner)).json()
    for route in ("/foods", "/dishes"):
        results = (await client.get(route + "?q=pho+bo", headers=owner)).json()
        assert [row["id"] for row in results[:2]] == [key, "pho-bo"]
        assert (await client.get(route + "?q=pho+bo", headers=other)).json()[0]["id"] == "pho-bo"
    log = await client.post("/meals/log", headers=owner, json={"text": "2 phần phở bò"})
    suggestion, = log.json()["suggestions"]
    assert suggestion["recipe_id"] == key and suggestion["calories"] == 231
    assert log.json()["status"] == "review"
    pick = {"source": "recipe", "recipe_id": key, "quantity": 2}
    body = {"items": [pick]}
    assert (await client.post("/meals/drafts", headers=other, json=body)).status_code == 404
    assert (await client.put(path, headers=other, json=RECIPE)).status_code == 404
    assert (await client.delete(path, headers=other)).status_code == 404
    draft = (await client.post("/meals/drafts", headers=owner, json=body)).json()
    assert draft["calories"] == 231 and not draft["confirmed_at"]
    assert draft["items"][0]["food"]["unit"] == "serving"
    assert (await client.delete(url, headers=owner)).status_code == 204
    assert (await client.get("/meals/today", headers=owner)).json()["total"] == 0
    edited = await client.put(path, headers=owner, json={
        **RECIPE, "name": "Món mới",
        "items": [{"ref": recipe["items"][1]["ref"], "amount": 200}],
    })
    assert edited.json()["serving"]["calories"] == 101
    stale = await client.put(path, headers=owner, json={
        **RECIPE, "items": [{"ref": recipe["items"][0]["ref"], "amount": 200}],
    })
    assert stale.status_code == 422
    result = await client.post("/meals/log/selection", headers=owner, json={
        "items": [{**pick, "quantity": 0.5}],
    })
    assert result.json()["meal"]["calories"] == 51
    exported = (await client.get(f"/profiles/{profile}/data", headers=owner)).json()
    assert len(exported["personal_recipes"]) == 2
    assert len(exported["personal_recipe_items"]) == 3
    assert (await client.delete(path, headers=owner)).status_code == 204
    saved = await client.put(f"/meals/{draft['id']}/confirmation", headers=owner)
    assert saved.json()["calories"] == 231
    assert (await client.post("/profiles/" + profile + "/withdraw-consent", headers=owner,
                              json={"password": "MealTest-9876321!"})).status_code == 204
    assert not await db.scalar(select(personal_recipes.c.id).where(
        personal_recipes.c.profile_id == UUID(profile),
    ))
    assert not await db.scalar(select(personal_recipe_items.c.recipe_id).where(
        personal_recipe_items.c.recipe_id.in_([UUID(copy["id"]), UUID(key)]),
    ))


# nnkienn: chặn số sai, dữ liệu tự tính và nguồn nhãn không tồn tại
@pytest.mark.anyio
async def test_recipe_validation(auth_case):
    client, mail, _ = auth_case
    profile, owner = await sign_in(client, mail)
    assert (await client.post("/recipes", json=RECIPE, headers=owner)).status_code == 409
    await prepare_health(client, profile, owner)
    for change in ({"name": " "}, {"name": "a" * 81}, {"items": []}, {"items": [RICE] * 31},
                   {"items": [{**RICE, "amount": 0}]}, {"servings": 0}, {"servings": 21},
                   {"servings": 1.5}, {"calories": 1}):
        result = await client.post("/recipes", json=RECIPE | change, headers=owner)
        assert result.status_code == 422
    for ref in ({"food_id": "missing"}, {"saved_id": str(uuid4())}):
        response = await client.post("/recipes", headers=owner, json={
            **RECIPE, "items": [{"ref": ref, "amount": 50}],
        })
        assert response.is_error
    assert not (await client.get("/recipes", headers=owner)).json()


# nnkienn: không gọi model, giữ nguyên ml và phần khi lưu bữa có nhãn khác đơn vị
@pytest.mark.anyio
async def test_recipe_mixed_units_and_text(auth_case):
    client, mail, _ = auth_case
    profile, owner = await sign_in(client, mail)
    await prepare_health(client, profile, owner)
    model = FakeLLM()
    client._transport.app.state.llm = model
    meal = (await client.post("/meals/log/selection", headers=owner, json={"items": [
        {**MANUAL, "unit": "ml", "amount": 200}, {**MANUAL, "unit": "serving", "amount": 1},
    ]})).json()["meal"]
    recipe = (await client.post("/recipes", headers=owner, json={
        "meal_id": meal["id"], "name": "Sữa và bánh", "servings": 3,
    })).json()
    assert recipe["serving"]["calories"] == 101
    assert [part["label"]["unit"] for part in recipe["items"]] == ["ml", "serving"]
    logged = await client.post("/meals/log", headers=owner, json={"text": "nửa phần sữa và bánh"})
    suggestion, = logged.json()["suggestions"]
    assert suggestion["calories"] == 51 and suggestion["recipe_id"] == recipe["id"]
    selection = {"source": "recipe", "recipe_id": recipe["id"], "quantity": 5}
    warning = await client.post("/meals/drafts", headers=owner, json={"items": [selection]})
    assert warning.json()["code"] == "meal_confirmation_required"
    for change in ({"quantity": 0}, {"quantity": 21}, {"calories": 1}):
        invalid = await client.post("/meals/drafts", headers=owner,
                                    json={"items": [selection | change]})
        assert invalid.status_code == 422
    assert not model.calls


# nnkienn: món nhà có liên từ trong bữa ghép vẫn đi qua xem trước và sửa lượng chung
@pytest.mark.anyio
async def test_recipe_in_mixed_meal(auth_case):
    client, mail, _ = auth_case
    profile, owner = await sign_in(client, mail)
    await prepare_health(client, profile, owner)
    model = FakeLLM()
    client._transport.app.state.llm = model
    recipe = (await client.post("/recipes", headers=owner, json={
        **RECIPE, "name": "Cơm với mè",
    })).json()
    result = await client.post("/meals/log", headers=owner, json={
        "text": "1 phần cơm với mè, 100 g chuối",
    })
    home, banana = result.json()["suggestions"]
    assert home["recipe_id"] == recipe["id"] and home["calories"] == 65
    assert banana["food_id"] == "chuoi" and banana["amount_g"] == 100
    plain = await client.post("/meals/log", headers=owner, json={"text": "2 phan com voi me"})
    choice, = plain.json()["suggestions"]
    assert choice["recipe_id"] == recipe["id"] and choice["quantity"] == 2
    assert not model.calls
    draft = (await client.post("/meals/drafts", headers=owner, json={"items": [
        {"source": "recipe", "recipe_id": home["recipe_id"], "quantity": home["quantity"]},
        {"source": "catalog", "food_id": banana["food_id"], "amount": banana["amount_g"]},
    ]})).json()
    url = f"/meals/{draft['id']}"
    saved = await client.put(url + "/confirmation", headers=owner)
    assert saved.json()["calories"] == home["calories"] + banana["calories"]
    edited = await client.put(url + "/portions", headers=owner, json={"amounts": [1.5, 100]})
    assert edited.json()["items"][0]["calories"] == 98
    invalid = await client.put(url + "/portions", headers=owner, json={"amounts": [21, 100]})
    assert invalid.status_code == 422
    assert recipe["id"] not in (await client.get("/dishes/catalog", headers=owner)).text
