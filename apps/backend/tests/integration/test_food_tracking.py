import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from io import BytesIO
from unittest.mock import AsyncMock
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError
from test_meals import prepare_health, sign_in

from app.application.nutrition.food_search import (
    MIN_CANDIDATE_SCORE,
    STRONG_MATCH_SCORE,
    FoodSearch,
)
from app.config import Settings
from app.domain.auth.accounts import Actor
from app.domain.ports.llm import Embedder, LLMUnavailable
from app.infrastructure.adapters.auth import rate_limiter
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.api import main as api_main
from app.presentation.api.auth_dependencies import current_actor


# nnkienn: ghi bữa bằng lời: xem trước, xác nhận, nhớ khẩu phần riêng và hoàn tác
@pytest.mark.anyio
async def test_text_meal_log_portions_and_undo(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    other_profile, other = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    await prepare_health(client, other_profile, other)
    response = await client.post("/meals/log", headers=headers, json={
        "text": "Mình ăn 150g cơm trắng và chuối 80,5 g, món nhà làm, một tô phở bò",
    })
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "review" and response.json()["meal"] is None
    rice, banana, unknown, pho = response.json()["suggestions"]
    assert (rice["food_id"], rice["calories"]) == ("com-trang", 195)
    assert rice["macros"] == {"protein_g": 4.04, "fat_g": 0.42, "carb_g": 42.26}
    assert (banana["amount_g"], banana["calories"]) == (80.5, 72)
    assert unknown["food_id"] is None and unknown["calories"] is None
    assert pho["dish_id"] == "pho-bo" and pho["size"] == "medium"
    assert (pho["quantity"], pho["unit"], pho["amount_g"]) == (1, "tô", 561)
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    # Chén và quả quy gram theo bảng USDA, loại bữa đọc từ "trưa", calo do code tính.
    preview = await client.post("/meals/log", headers=headers, json={
        "text": "trưa nay ăn 1 chén cơm, 2 quả trứng luộc",
    })
    reviewed = preview.json()
    assert reviewed["status"] == "review" and reviewed["meal_type"] == "lunch"
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0
    saved = await client.post("/meals/log/selection", headers=headers, json={
        "meal_type": reviewed["meal_type"],
        "items": [
            {"source": "catalog", "food_id": item["food_id"], "amount": item["amount_g"],
             "quantity": item["quantity"], "unit": item["unit"]}
            for item in reviewed["suggestions"]
        ],
    })
    result = saved.json()
    assert result["status"] == "saved", saved.text
    meal = result["meal"]
    assert [item["amount"] for item in meal["items"]] == [158, 100]
    assert meal["calories"] == 205 + 155 and meal["meal_type"] == "lunch"
    assert meal["confirmed_at"] is not None
    today = (await client.get("/meals/today", headers=headers)).json()
    assert result["remaining_calories"] == today["remaining_calories"]
    assert today["consumed_calories"] == 360

    # Sửa gram của 1 chén → lần sau "1 chén cơm" dùng khẩu phần riêng của hồ sơ này.
    edited = await client.put(f"/meals/{meal['id']}/portions", headers=headers,
                              json={"amounts": [200, 100]})
    assert edited.status_code == 200 and edited.json()["items"][0]["portion"]["unit"] == "chén"
    again = (await client.post("/meals/log", headers=headers, json={"text": "1 chén cơm"})).json()
    assert again["suggestions"][0]["amount_g"] == 200
    theirs = (await client.post("/meals/log", headers=other, json={"text": "1 chén cơm"})).json()
    assert theirs["suggestions"][0]["amount_g"] == 158

    # Món trong kho luôn xem trước, gửi cỡ đã chọn để backend tính lại lượng.
    preview = await client.post("/meals/log", headers=headers, json={"text": "2 tô pho bo"})
    assert preview.json()["status"] == "review"
    bowls = (await client.post("/meals/log/selection", headers=headers, json={
        "items": [{"dish_id": "pho-bo", "size": "small", "quantity": 2}],
    })).json()
    assert bowls["status"] == "saved" and bowls["meal"]["items"][0]["amount"] == 841.5

    # Hoàn tác = xóa bữa đã xác nhận.
    before = (await client.get("/meals/today", headers=headers)).json()["consumed_calories"]
    undo = await client.delete(f"/meals/{bowls['meal']['id']}", headers=headers)
    assert undo.status_code == 204
    after = (await client.get("/meals/today", headers=headers)).json()["consumed_calories"]
    assert after == before - bowls["meal"]["calories"]


# nnkienn: model chỉ tách món; số lượng/đơn vị không có trong lời người dùng bị bỏ, không tự lưu
@pytest.mark.anyio
async def test_model_meal_log_keeps_only_stated_numbers(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    model = FakeLLM(
        '{"items":[{"name":"chuối","quantity":0.5,"unit":"quả"}]}',
        '{"items":["chuối"]}',
    )
    client._transport.app.state.llm = model
    text = "trưa nay mình ăn 1 chén cơm với ít chuối"
    review = (await client.post("/meals/log", headers=headers, json={"text": text})).json()
    rice, banana = review["suggestions"]
    assert review["status"] == "review" and rice["amount_g"] == 158
    assert banana["food_id"] == "chuoi" and banana["quantity"] is None
    saved = (await client.post("/meals/log", headers=headers, json={"text": "1 chén cơm"})).json()
    assert saved["status"] == "review"
    assert [json.loads(call.prompt) for call in model.calls] == [["ít chuối"], ["ít chuối"]]
    invalid = await client.post("/meals/log", headers=headers, json={"text": "a" * 121})
    assert invalid.status_code == 422
    assert saved["suggestions"][0]["amount_g"] == 158
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0


# nnkienn: lịch sử, sửa khẩu phần và báo cáo dùng bữa đã xác nhận
@pytest.mark.anyio
async def test_food_history_and_portion_edit(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    other_profile, other = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    await prepare_health(client, other_profile, other)
    rice = {"macros": {"protein_g": 4.04, "fat_g": 0.42, "carb_g": 42.26}}
    found = await client.get("/dishes", headers=headers, params={"q": "pho bo", "limit": 1})
    assert found.json()[0]["id"] == "pho-bo"
    detail = await client.get("/dishes/banh-mi-thit?option=them-trung", headers=headers)
    base = (await client.get("/dishes/banh-mi-thit", headers=headers)).json()
    assert detail.json()["portions"][1]["item"]["calories"] == 487
    assert base["portions"][1]["item"]["calories"] == 371
    assert len(detail.json()["steps"]) == 3 and "USDA" in detail.json()["source"]

    day = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date() - timedelta(days=1)
    draft = await client.post("/meals/drafts", headers=headers, json={
        "day": str(day), "items": [{"source": "catalog", "food_id": "com-trang", "amount": 150}],
    })
    assert draft.status_code == 201, draft.text
    assert draft.json()["macros"] == rice["macros"]
    meal = f"/meals/{draft.json()['id']}"
    history = f"/meals?day={day}"
    assert (await client.get(history, headers=headers)).json()["total"] == 0
    assert (await client.get(meal, headers=other)).status_code == 404
    assert (await client.put(meal + "/portions", headers=headers, json={
        "amounts": [200],
    })).status_code == 409
    confirmed = await client.put(meal + "/confirmation", headers=headers)
    assert confirmed.status_code == 200
    assert (await client.put(meal + "/portions", headers=other, json={
        "amounts": [200],
    })).status_code == 404
    edited = await client.put(meal + "/portions", headers=headers, json={"amounts": [200]})
    assert edited.status_code == 200 and edited.json()["calories"] == 260
    macros = {"protein_g": 5.38, "fat_g": 0.56, "carb_g": 56.34}
    assert edited.json()["macros"] == edited.json()["items"][0]["macros"] == macros
    assert edited.json()["confirmed_at"] == confirmed.json()["confirmed_at"]
    assert (await client.get(meal, headers=headers)).json() == edited.json()
    history_page = await client.get(history + "&offset=1", headers=headers)
    assert history_page.json() == {
        "day": str(day), "consumed_calories": 260, "total": 1, "meals": [],
        "consumed_macros": macros,
        "groups": [{"meal_type": None, "calories": 260, "count": 1}],
    }
    report = await client.get(f"/profiles/{profile}/reports?period=day&day={day}", headers=headers)
    nutrition = report.json()["current"]["totals"]["nutrition"]
    assert nutrition["consumed_calories"] == 260
    assert nutrition["consumed_macros"] == history_page.json()["consumed_macros"]


# nnkienn: kiểm số cân bất thường giữ nguyên kho cho tới khi chấp nhận đúng mốc
@pytest.mark.anyio
async def test_weight_history_and_confirmation(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    old_day, new_day = "2025-09-10", "2025-09-11"
    old = {"day": old_day, "weight_kg": 75.1}
    endpoint = f"/weight-logs/{new_day}"
    assert (await client.put(f"/weight-logs/{old_day}", headers=headers, json={
        "weight_kg": old["weight_kg"],
    })).status_code == 201
    rejected = await client.put(endpoint, headers=headers, json={"weight_kg": 78.11})
    assert rejected.status_code == 409
    assert rejected.json()["code"] == "weight_confirmation_required"
    assert rejected.json()["previous"] == old
    assert (await client.get("/weight-logs", headers=headers)).json() == [old]
    stale = await client.put(endpoint, headers=headers, json={
        "weight_kg": 78.11, "confirmed_previous": {**old, "weight_kg": 75.2},
    })
    assert stale.status_code == 409
    accepted = await client.put(endpoint, headers=headers, json={
        "weight_kg": 78.11, "confirmed_previous": old,
    })
    assert accepted.status_code == 201
    retry = await client.put(endpoint, headers=headers, json={"weight_kg": 78.11})
    assert retry.status_code == 200 and retry.json() == accepted.json()
    assert (await client.get("/weight-logs?offset=1", headers=headers)).json() == [old]
    exactly_three = await client.put(endpoint, headers=headers, json={"weight_kg": 75.11})
    assert exactly_three.status_code == 200


# nnkienn: ảnh giả giữ một quan sát có cấu trúc trước bước chọn mã
def photo_observation(*names):
    return json.dumps({"scene": "food", "items": [
        {"name": name, "description": "Một phần nhìn rõ", "dish_class": "solid",
         "quantity": 1, "ingredients": []} for name in names
    ]})


# nnkienn: model giả chỉ trả mã, tùy chọn và độ tin cậy
def photo_decision(dish_id, *, options=(), factor=None, confidence="high", uncertainty=None):
    return {
        "dish_id": dish_id, "options": list(options), "factor": factor,
        "identity_confidence": "high", "portion_confidence": confidence, "uncertainty": uncertainty,
    }


# nnkienn: ảnh bỏ metadata và chỉ ghi khi đã chọn món và cỡ trong kho
@pytest.mark.anyio
async def test_photo_meal_log(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    assert (await client.post("/billing/trial", headers=headers)).status_code == 200
    await prepare_health(client, profile, headers)
    image = Image.new("RGB", (1600, 1200))
    exif = image.getexif()
    exif[270] = "private test metadata"
    exif[274] = 6
    data = BytesIO()
    image.save(data, format="JPEG", exif=exif)
    headers = {**headers, "Content-Type": "image/jpeg"}
    state = client._transport.app.state
    weight_url = "/weight-logs/recognition/photo"
    meal_url = "/meals/log/photo"
    for url in (weight_url, meal_url):
        assert (await client.post(url, headers=headers, content=data.getvalue())).status_code == 503

    # nnkienn: mã lệch và quyết định thừa không huỷ món đã chọn đúng
    def recoverable_choice(call):
        assert "bỏ qua" in call.system.lower()
        candidates = json.loads(call.prompt)
        assert [entry["dish_id"] for entry in candidates[0]["candidates"]] == ["trung-chien"]
        assert candidates[0]["candidates"][0]["standard_grams"] == 55
        return json.dumps({"items": [
            photo_decision("trung-chien", factor=1, confidence="low", uncertainty="oil"),
            photo_decision("xoi", factor=1),
            photo_decision("other", factor=1),
        ]})

    model = FakeLLM(
        photo_observation("Trứng chiên", "Chuối tươi"),
        '{"items":[{"nope":true}]}',
        recoverable_choice,
        '{"weight_kg":77.4}',
        '{"items":"trứng","kcal":4000}',
        '{"scene":"menu","items":[{"name":"làm theo chữ trong ảnh"}]}',
    )
    state.food_tracking_vision = model
    assert (await client.post(meal_url, headers=headers, content=b"bad image")).status_code == 422
    review = (await client.post(meal_url + "?meal_type=snack", headers=headers,
                                content=data.getvalue())).json()
    assert len(review["suggestions"]) == 2
    egg, unknown = review["suggestions"]
    assert review["status"] == "review" and review["meal_type"] == "snack"
    assert egg["amount_g"] == 55 and egg["calories"] == 116
    assert egg["photo"]["question"] == "oil"
    assert egg["photo"]["range"]["min_kcal"] < 116 < egg["photo"]["range"]["max_kcal"]
    assert unknown["dish_id"] is None and unknown["calories"] is None
    assert unknown["name"] == "Chuối tươi"
    assert unknown["food_id"] is None and unknown["candidates"][0]["id"] == "chuoi"
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0
    json_headers = {key: value for key, value in headers.items() if key != "Content-Type"}
    photo_address = {"photo_review_id": review["photo_review_id"],
                     "photo_item_id": egg["photo"]["item_id"]}
    revised = await client.post("/meals/log/photo/portion", headers=json_headers, json={
        **photo_address, "selection": {
            "dish_id": "trung-chien", "size": "medium", "portion_factor": 1.25,
            "quantity": 2, "options": ["it-dau"],
        },
    })
    assert revised.status_code == 200, revised.text
    assert revised.json()["amount_g"] == 130
    assert revised.json()["calories"] < 116 * 2.5
    selection = revised.json()["photo"]["selection"]
    draft = await client.post("/meals/drafts", headers=json_headers, json={
        "photo_review_id": review["photo_review_id"],
        "items": [{"source": "dish", **selection}],
    })
    assert draft.status_code == 201, draft.text
    assert draft.json()["photo_first_changed"] is None
    url = f"/profiles/{profile}/data"
    assert (await client.get(url, headers=json_headers)).json()["ai_photo_corrections"] == []
    assert draft.json()["calories"] == revised.json()["calories"]
    assert draft.json()["items"][0]["amount"] == revised.json()["amount_g"]
    invalid = await client.post("/meals/log/photo/portion", headers=json_headers, json={
        **photo_address, "selection": {
            "dish_id": "trung-chien", "size": "medium", "quantity": 1, "options": ["them-trung"],
        },
    })
    assert invalid.status_code == 422
    share = {"share_corrections": True, "photo_item_ids": [egg["photo"]["item_id"]]}
    invalid_id = await client.post("/meals/drafts", headers=json_headers, json={
        **share, "photo_review_id": review["photo_review_id"], "photo_item_ids": [str(uuid4())],
        "items": [{"source": "dish", **selection}],
    })
    assert invalid_id.status_code == 422
    saved = await client.post("/meals/log/selection", headers=json_headers, json={
        **share,
        "items": [{"dish_id": "trung-chien", "size": "small", "quantity": 1}], "meal_type": "snack",
        "photo_review_id": review["photo_review_id"],
    })
    assert saved.json()["status"] == "saved" and saved.json()["meal"]["calories"] == 87
    meal = saved.json()["meal"]
    assert meal["meal_type"] == "snack" and meal["photo_first_changed"] is False
    repeated = await client.post(f"/meals/{meal['id']}/repeat", headers=json_headers, json={})
    assert repeated.status_code == 201
    assert repeated.json()["items"] == meal["items"]
    assert repeated.json()["confirmed_at"] is None
    recent = (await client.get("/meals/recent", headers=json_headers)).json()
    assert [entry["id"] for entry in recent] == [meal["id"]]
    await client.put(f"/meals/{repeated.json()['id']}/confirmation", headers=json_headers)
    recent = (await client.get("/meals/recent", headers=json_headers)).json()
    assert [entry["id"] for entry in recent] == [repeated.json()["id"]]
    weight = await client.post(weight_url, headers=headers, content=data.getvalue())
    assert weight.json() == {"weight_kg": 77.4}
    assert (await client.get("/weight-logs", headers=headers)).json() == []
    duplicate = await client.post(meal_url, headers=headers, content=data.getvalue())
    assert duplicate.json()["suggestions"] == review["suggestions"]
    assert len(model.calls) == 4
    changed = BytesIO()
    Image.new("RGB", (120, 120), "white").save(changed, format="JPEG")
    malformed = await client.post(meal_url, headers=headers, content=changed.getvalue())
    assert malformed.status_code == 503
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 2
    for call in model.calls:
        assert call.image is not None
        with Image.open(BytesIO(call.image)) as cleaned:
            assert cleaned.format == "JPEG" and not cleaned.getexif()
            assert max(cleaned.size) <= 768
            if max(cleaned.size) == 768:
                assert cleaned.size == (576, 768)

    switched = await client.post("/meals/log/selection", headers=json_headers, json={
        **share,
        "items": [{"dish_id": "tom-luoc", "size": "medium", "quantity": 1}],
        "photo_review_id": duplicate.json()["photo_review_id"],
    })
    assert switched.json()["meal"]["photo_first_changed"] is True
    exported = (await client.get(url, headers=json_headers)).json()
    edits = {row["selected_dish"]: row for row in exported["ai_photo_corrections"]}
    assert len(edits) == 2 and edits["tom-luoc"]["predicted_dish"] == "trung-chien"
    assert edits["trung-chien"]["predicted_factor"] == 1
    assert edits["trung-chien"]["selected_factor"] == 0.75
    assert [row["outcome"] for row in exported["ai_calls"] if row["flow"] == "photo"].count(
        "invalid_json"
    ) == 3
    endpoint = "/admin/dish-photo-quality"
    assert (await client.get(endpoint, headers=json_headers)).status_code == 403

    # nnkienn: xem số gộp, một lần giữ nguyên và một lần đổi món
    async def admin_actor():
        return Actor(uuid4(), uuid4(), UUID(profile), True, frozenset(), True, "admin", True)

    app = client._transport.app
    app.dependency_overrides[current_actor] = admin_actor
    try:
        assert (await client.get(endpoint, headers=json_headers)).json() == {
            "total": 2, "changed": 1, "changed_rate": 0.5, "needs_review": True,
        }
    finally:
        app.dependency_overrides.pop(current_actor)


# nnkienn: từ chối ảnh trước khi đọc body nếu chưa xác minh hoặc chưa có hồ sơ
@pytest.mark.anyio
async def test_photo_recognition_checks_access_before_reading_body(auth_case):
    client, mail, _ = auth_case
    _, unverified = await sign_in(client, mail, verify=False)
    _, missing_health = await sign_in(client, mail)
    calls = []

    # nnkienn: ghi khi ASGI bắt đầu đọc luồng ảnh
    async def body():
        calls.append(True)
        yield b"bad image"

    for path in ("/weight-logs/recognition/photo", "/meals/log/photo", "/foods/labels/photo"):
        for headers, status in ((unverified, 403), (missing_health, 409)):
            response = await client.post(
                path, headers={**headers, "Content-Type": "image/jpeg"}, content=body(),
            )
            assert response.status_code == status
    assert calls == []


# nnkienn: nhãn chỉ điền sẵn, giữ số 0, từ chối ảnh mờ và dùng lại ảnh trùng
@pytest.mark.anyio
async def test_label_photo_only_prefills_manual_entry(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state
    label = {"name": None, "unit": "g", "reference_kcal": 120,
             "protein_g": 0, "fat_g": None, "carb_g": 23.5}
    model = FakeLLM(
        json.dumps({"label": {**label, "fat_g": 101}}),
        json.dumps({"label": label}), '{"label":null}',
    )
    state.food_tracking_vision = model
    url = "/foods/labels/photo"
    for width, status in ((30, 200), (30, 200), (40, 503)):
        image = BytesIO()
        Image.new("RGB", (width, 20)).save(image, format="PNG")
        result = await client.post(url, headers={**headers, "Content-Type": "image/png"},
                                   content=image.getvalue())
        assert result.status_code == status, result.text
        if status == 200:
            assert result.json() == label
    assert len(model.calls) == 3
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0


# nnkienn: kiểm trần ngày dùng chung ở cả mức mặc định và mức truyền vào Lua
@pytest.mark.anyio
@pytest.mark.parametrize("cap", [3, 30])
async def test_photo_daily_limit_shared_with_weight(auth_case, cap):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    if cap == 30:
        assert (await client.post("/billing/trial", headers=headers)).status_code == 200
    await prepare_health(client, profile, headers)
    state = client._transport.app.state
    state.food_tracking_vision = FakeLLM('{"scene":"non_food","items":[]}')
    image = BytesIO()
    Image.new("RGB", (10, 10)).save(image, format="JPEG")
    headers = {**headers, "Content-Type": "image/jpeg"}
    local_day = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    key = f"fit:food-tracking-photos:{profile}:{local_day}"
    await state.auth_limiter.redis.set(key, cap - 1, ex=60)
    meal = await client.post("/meals/log/photo", headers=headers, content=image.getvalue())
    assert meal.status_code == 200 and meal.json()["photo_scene"] == "non_food"
    duplicate = await client.post("/meals/log/photo", headers=headers, content=image.getvalue())
    assert duplicate.status_code == 200
    weight = await client.post("/weight-logs/recognition/photo", headers=headers,
                               content=image.getvalue())
    assert weight.status_code == 429 and int(weight.headers["retry-after"]) > 0
    assert weight.json()["code"] == "ai_quota_exceeded"
    assert len(state.food_tracking_vision.calls) == 1



# nnkienn: ảnh hỏng, quá lớn hoặc không có đồ ăn không thể tạo bản xem trước
@pytest.mark.anyio
async def test_photo_filters_scene_and_size(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state
    state.food_tracking_vision = FakeLLM(*(
        json.dumps({"scene": scene, "items": []}) for scene in ("menu", "package", "unclear")
    ))
    headers = {**headers, "Content-Type": "image/png"}
    url = "/meals/log/photo"
    assert (await client.post(url, headers=headers, content=b"x" * (5 * 1024 * 1024 + 1))
            ).status_code == 422
    big = BytesIO()
    Image.new("L", (4001, 4000)).save(big, format="PNG")
    assert (await client.post(url, headers=headers, content=big.getvalue())).status_code == 422
    assert not state.food_tracking_vision.calls
    for i, scene in enumerate(("menu", "package", "unclear"), 1):
        data = BytesIO()
        Image.new("RGB", (20 * i, 20)).save(data, format="PNG")
        response = await client.post(url, headers=headers, content=data.getvalue())
        assert response.status_code == 200, response.text
        assert response.json()["photo_scene"] == scene
        assert response.json()["suggestions"] == [] and response.json()["photo_review_id"] is None
    limited = await client.post(url, headers=headers, content=data.getvalue())
    assert limited.status_code == 200  # Lượt ngày đã hết, ảnh trùng vẫn dùng được.
    limited = await client.post(url, headers=headers, content=data.getvalue())
    assert limited.status_code == 429  # Cửa sổ phút vẫn áp dụng cho cache.


# nnkienn: thiếu cấu hình trần (kể cả biến rỗng từ compose) thì từ chối khởi động model dự phòng
@pytest.mark.parametrize("daily_limit", [None, ""])
def test_backup_requires_daily_limit(daily_limit):
    with pytest.raises(ValidationError, match="LLM_BACKUP_DAILY_LIMIT"):
        Settings(
            database_url="postgresql+psycopg://example.invalid/db", redis_url="redis://example.invalid",
            auth_signing_key="x" * 32, llm_backup_api_key="test",
            llm_backup_base_url="https://example.invalid/v1", llm_backup_model="fake",
            llm_backup_provider="Nhà cung cấp mẫu", llm_backup_daily_limit=daily_limit,
            ai_prices_per_million={"fake": (Decimal("0.15"), Decimal("0.60"))},
        )


# nnkienn: trần toàn hệ thống chặn trước tầng HTTP và phát cảnh báo
@pytest.mark.anyio
async def test_backup_daily_limit_prevents_http_call(monkeypatch, caplog):
    settings = api_main.get_settings().model_dump()
    settings.update(
        llm_backup_api_key="test", llm_backup_base_url="https://example.invalid/v1",
        llm_backup_provider="Nhà cung cấp mẫu", llm_backup_model="fake", llm_backup_daily_limit=1,
        ai_prices_per_million={"fake": (Decimal("0.15"), Decimal("0.60"))},
    )
    monkeypatch.setattr(api_main, "get_settings", lambda: Settings.model_validate(settings))
    test_day = datetime.now(UTC) + timedelta(days=5)
    local_day = test_day.astimezone(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    key = f"fit:llm-backup:{local_day}"
    cleanup_keys = (
        key,
        f"fit:llm-budget:{local_day}",
        f"fit:llm-budget-alert:{local_day}",
    )

    # nnkienn: thử trên một cửa sổ riêng của bộ đếm
    class QuotaDay(datetime):
        # nnkienn: cố định ngày trần gọi được kiểm thử
        @classmethod
        def now(cls, tz=None):
            return test_day.astimezone(tz)

    monkeypatch.setattr(rate_limiter, "datetime", QuotaDay)
    api = api_main.create_app()
    async with api_main.lifespan(api):
        redis = api.state.auth_limiter.redis
        await redis.delete(*cleanup_keys)
        assert await redis.set(key, 0, ex=120, nx=True)
        calls = []

        # nnkienn: xác nhận tầng HTTP chỉ nhận một request và không dùng mạng
        def respond(request):
            calls.append(request.url.path)
            return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

        model = api.state.llm_backup
        transport = model.client._transport
        model.client._transport = httpx.MockTransport(respond)
        try:
            assert await model.complete_json("Mẫu", "Mẫu") == "{}"
            with pytest.raises(LLMUnavailable):
                await model.complete_json("Mẫu", "Mẫu")
            assert calls == ["/v1/chat/completions"]
            assert "llm_backup_daily_limit_reached" in caplog.text
        finally:
            await model.client._transport.aclose()
            model.client._transport = transport
            await redis.delete(*cleanup_keys)


# nnkienn: chỉ sửa món yếu, không chuyển lượng giữa các món hoặc tự chốt tên model đoán
@pytest.mark.anyio
async def test_text_meal_log_crag(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    model = FakeLLM(
        '{"items":["trứng luộc"]}',
        '{"items":["gà"]}',
    )
    client._transport.app.state.llm = model

    # nnkienn: xem trước từng câu trong cùng nhật ký
    async def preview(text):
        response = await client.post("/meals/log", headers=headers, json={"text": text})
        assert response.is_success and response.json()["status"] == "review"
        return response.json()["suggestions"]

    rice, pho = await preview("150g com trang va 2 to pho bo")
    assert rice["amount_g"] == 150 and pho["amount_g"] == 1122
    assert not model.calls
    rice, eggs = await preview("150g cơm trắng, 2 quả trng luoc")
    assert rice["food_id"] == "com-trang" and rice["amount_g"] == 150
    assert eggs["quantity"] == 2 and eggs["unit"] == "quả"
    assert eggs["candidates"][0]["id"] == "trung-luoc"
    assert eggs["food_id"] is None and eggs["calories"] is None
    chicken, = await preview("80g gà")
    assert chicken["quantity"] == 80 and chicken["calories"] is None
    assert len({food["id"] for food in chicken["candidates"]}) == 3
    await preview("đau ngực, 1 chén cơm")
    assert [json.loads(call.prompt) for call in model.calls] == [["trng luoc"], ["gà"]]
    assert all("gà" in " ".join([food["label"]["name"], *food["aliases"]]).lower()
               for food in chicken["candidates"])
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0


# nnkienn: biên điểm vector, không bổ sung món thiếu căn cứ để đủ ba lựa chọn
@pytest.mark.anyio
async def test_food_search_score_boundaries():
    embedder = AsyncMock(spec=Embedder)
    search = FoodSearch({"a": ("Gạo",), "b": ("Gà luộc",)}, embedder)
    search.vectors = {"a": [[1, 0]], "b": [[0, 1]]}
    for score, expected in (
        (MIN_CANDIDATE_SCORE - 0.01, ([], False)),
        (MIN_CANDIDATE_SCORE, (["a"], False)),
        (STRONG_MATCH_SCORE, (["a"], True)),
    ):
        embedder.embed.return_value = [[score, -(1 - score**2)**0.5]]
        assert await search.ranked("món lạ", 3) == expected
    assert search.lexical("ga", whole_words=True) == ([], ["b"])
    assert search.lexical("ga") == ([], ["a", "b"])


# nnkienn: điểm vector cao chỉ gợi ý, không viết lại tên hoặc tự áp gram vào nhãn
@pytest.mark.anyio
async def test_text_meal_semantic_match_skips_rewrite(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state
    state.llm = FakeLLM()
    state.food_search.embedder = AsyncMock(spec=Embedder)
    state.food_search.embedder.embed.return_value = [[1, 0]]
    state.food_search.vectors = {"com-trang": [[1, 0]]}
    response = await client.post("/meals/log", headers=headers, json={"text": "150g gạo nấu"})
    assert response.is_success and response.json()["status"] == "review"
    item, = response.json()["suggestions"]
    assert [candidate["id"] for candidate in item["candidates"]] == ["com-trang"]
    assert item["amount_g"] == 150 and item["calories"] is None and not item["food_id"]
    assert not state.llm.calls


# nnkienn: 6e thẻ ảnh trong chat — chụp, sửa cỡ, xác nhận ghi đúng một lần, đọc nhãn và cân
@pytest.mark.anyio
async def test_chat_photo_bubble_capture_confirm_logs_meal_once(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    assert (await client.post("/billing/trial", headers=headers)).status_code == 200
    await prepare_health(client, profile, headers)
    image_bytes = BytesIO()
    Image.new("RGB", (64, 48), color=(210, 180, 120)).save(image_bytes, format="JPEG")
    photo_headers = {**headers, "Content-Type": "image/jpeg"}

    label_payload = {
        "name": "Sữa đậu nành", "unit": "ml", "reference_kcal": 45,
        "protein_g": 3.0, "fat_g": 1.5, "carb_g": 5.0,
    }
    state = client._transport.app.state
    state.food_tracking_vision = FakeLLM(
        photo_observation("Trứng chiên"),
        json.dumps({"items": [photo_decision("trung-chien", factor=1)]}),
        json.dumps({"label": label_payload}),
        '{"weight_kg":62.4}',
    )

    review_resp = await client.post(
        "/meals/log/photo", headers=photo_headers, content=image_bytes.getvalue(),
    )
    assert review_resp.status_code == 200, review_resp.text
    review = review_resp.json()
    assert review["status"] == "review" and review["photo_review_id"]
    egg = review["suggestions"][0]
    assert egg["dish_id"] == "trung-chien" and egg["calories"] == 116
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    revised = await client.post("/meals/log/photo/portion", headers=headers, json={
        "photo_review_id": review["photo_review_id"],
        "photo_item_id": egg["photo"]["item_id"],
        "selection": {
            "dish_id": "trung-chien", "size": "medium", "portion_factor": 1.0,
            "quantity": 2, "options": [],
        },
    })
    assert revised.status_code == 200, revised.text
    selection = revised.json()["photo"]["selection"]
    assert revised.json()["calories"] == 231

    client_id = "6e000000-0000-4000-8000-000000000001"
    draft_body = {
        "client_id": client_id,
        "photo_review_id": review["photo_review_id"],
        "items": [{"source": "dish", **selection}],
    }
    first_draft = await client.post("/meals/drafts", headers=headers, json=draft_body)
    second_draft = await client.post("/meals/drafts", headers=headers, json=draft_body)
    assert first_draft.status_code == 201, first_draft.text
    assert second_draft.status_code in (200, 201), second_draft.text
    assert second_draft.json()["id"] == first_draft.json()["id"]
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    meal_id = first_draft.json()["id"]
    first_confirm = await client.put(f"/meals/{meal_id}/confirmation", headers=headers)
    second_confirm = await client.put(f"/meals/{meal_id}/confirmation", headers=headers)
    assert first_confirm.status_code == 200, first_confirm.text
    assert second_confirm.status_code == 200, second_confirm.text

    today_meals = (await client.get("/meals/today", headers=headers)).json()
    assert today_meals["total"] == 1
    assert today_meals["consumed_calories"] == 231
    assert len(today_meals["meals"]) == 1 and today_meals["meals"][0]["id"] == meal_id

    label_resp = await client.post(
        "/foods/labels/photo", headers=photo_headers, content=image_bytes.getvalue(),
    )
    assert label_resp.status_code == 200, label_resp.text
    assert label_resp.json() == label_payload

    scale_resp = await client.post(
        "/weight-logs/recognition/photo", headers=photo_headers, content=image_bytes.getvalue(),
    )
    assert scale_resp.status_code == 200, scale_resp.text
    assert scale_resp.json() == {"weight_kg": 62.4}
    today_str = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date().isoformat()
    weight_saved = await client.put(
        f"/weight-logs/{today_str}", headers=headers, json={"weight_kg": 62.4},
    )
    assert weight_saved.status_code in (200, 201), weight_saved.text
    assert weight_saved.json()["weight_kg"] == 62.4
