from datetime import datetime, timedelta
from io import BytesIO
from zoneinfo import ZoneInfo

import pytest
from PIL import Image
from test_meals import prepare_health, sign_in

from app.infrastructure.adapters.llm.fake import FakeLLM


# nnkienn: ghi bữa bằng lời: tự lưu khi chắc chắn, hỏi lại khi thiếu, nhớ khẩu phần riêng, hoàn tác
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
    assert pho["food_id"] == "pho-thit" and pho["portion_text"] == "1 tô"
    assert (pho["quantity"], pho["unit"], pho["amount_g"]) == (1, "tô", None)
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    # Chén và quả quy gram theo bảng USDA, loại bữa đọc từ "trưa", calo do code tính.
    saved = await client.post("/meals/log", headers=headers, json={
        "text": "trưa nay ăn 1 chén cơm, 2 quả trứng luộc",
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
    assert again["meal"]["items"][0]["amount"] == 200
    theirs = (await client.post("/meals/log", headers=other, json={"text": "1 chén cơm"})).json()
    assert theirs["meal"]["items"][0]["amount"] == 158

    # "Tô" không có trong bảng: người dùng nhập gram một lần rồi được nhớ.
    draft = await client.post("/meals/drafts", headers=headers, json={"items": [{
        "source": "catalog", "food_id": "pho-thit", "amount": 450, "quantity": 1, "unit": "tô",
    }]})
    await client.put(f"/meals/{draft.json()['id']}/confirmation", headers=headers)
    bowls = (await client.post("/meals/log", headers=headers, json={"text": "2 tô phở bò"})).json()
    assert bowls["status"] == "saved" and bowls["meal"]["items"][0]["amount"] == 900

    # Hoàn tác = xóa bữa vừa tự lưu.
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
        '{"items":[{"name":"cơm","quantity":1,"unit":"chén"},'
        '{"name":"chuối","quantity":0.5,"unit":"quả"}]}',
        '{"items":[{"name":"cơm","quantity":1,"unit":"chén"}]}',
    )
    client._transport.app.state.llm = model
    text = "trưa nay mình ăn 1 chén cơm với ít chuối"
    review = (await client.post("/meals/log", headers=headers, json={"text": text})).json()
    rice, banana = review["suggestions"]
    assert review["status"] == "review" and rice["amount_g"] == 158
    assert banana["food_id"] == "chuoi" and banana["quantity"] is None
    saved = (await client.post("/meals/log", headers=headers, json={"text": "1 chén cơm"})).json()
    assert saved["status"] == "saved" and model.calls[0].prompt == text
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 1


# nnkienn: lịch sử, sửa khẩu phần và báo cáo dùng bữa đã xác nhận
@pytest.mark.anyio
async def test_food_history_and_portion_edit(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    other_profile, other = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    await prepare_health(client, other_profile, other)
    rice = {"macros": {"protein_g": 4.04, "fat_g": 0.42, "carb_g": 42.26}}
    found = await client.get("/foods", headers=headers, params={"q": "pho bo", "limit": 1})
    assert found.json()[0]["id"] == "pho-thit"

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


# nnkienn: ảnh bỏ metadata, đầu ra model qua schema, chỉ tự lưu khi mọi món quy được gram
@pytest.mark.anyio
async def test_photo_meal_log(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    image = Image.new("RGB", (1600, 1200))
    exif = image.getexif()
    exif[270] = "private test metadata"
    data = BytesIO()
    image.save(data, format="JPEG", exif=exif)
    headers = {**headers, "Content-Type": "image/jpeg"}
    state = client._transport.app.state
    weight_url = "/weight-logs/recognition/photo"
    meal_url = "/meals/log/photo"
    for url in (weight_url, meal_url):
        assert (await client.post(url, headers=headers, content=data.getvalue())).status_code == 503

    model = FakeLLM(
        '{"items":[{"name":"chuối","quantity":1,"unit":"quả"},'
        '{"name":"món lạ","quantity":2,"unit":"g"}]}',
        '{"items":[{"name":"chuối","quantity":1,"unit":"trái"}]}',
        '{"weight_kg":77.4}',
        '{"names":["chuối"]}', '{"items":"chuối"}',
    )
    state.food_tracking_vision = model
    assert (await client.post(meal_url, headers=headers, content=b"bad image")).status_code == 422
    review = (await client.post(meal_url, headers=headers, content=data.getvalue())).json()
    banana, unknown = review["suggestions"]
    assert review["status"] == "review" and banana["amount_g"] == 118
    assert unknown["food_id"] is None and unknown["quantity"] is None
    saved = await client.post(meal_url + "?meal_type=snack", headers=headers,
                              content=data.getvalue())
    assert saved.json()["status"] == "saved" and saved.json()["meal"]["calories"] == 105
    assert saved.json()["meal"]["meal_type"] == "snack"
    weight = await client.post(weight_url, headers=headers, content=data.getvalue())
    assert weight.json() == {"weight_kg": 77.4}
    assert (await client.get("/weight-logs", headers=headers)).json() == []
    malformed = await client.post(meal_url, headers=headers, content=data.getvalue())
    assert malformed.status_code == 503
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 1
    for call in model.calls:
        assert call.image is not None
        with Image.open(BytesIO(call.image)) as cleaned:
            assert cleaned.format == "JPEG" and not cleaned.getexif()
            assert max(cleaned.size) == 768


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

    for path in ("/weight-logs/recognition/photo", "/meals/log/photo"):
        for headers, status in ((unverified, 403), (missing_health, 409)):
            response = await client.post(
                path, headers={**headers, "Content-Type": "image/jpeg"}, content=body(),
            )
            assert response.status_code == status
    assert calls == []
