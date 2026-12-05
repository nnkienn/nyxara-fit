from datetime import datetime, timedelta
from io import BytesIO
from zoneinfo import ZoneInfo

import pytest
from PIL import Image
from test_meals import prepare_health, sign_in

from app.infrastructure.adapters.llm.fake import FakeLLM


# nnkienn: kiểm tên tiếng Việt, calo có nguồn, lịch sử và sửa khẩu phần trong báo cáo
@pytest.mark.anyio
async def test_text_food_history_and_portion_edit(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    other_profile, other = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    await prepare_health(client, other_profile, other)
    response = await client.post("/meals/recognition", headers=headers, json={
        "text": "Mình ăn 150g cơm trắng và chuối 80,5 g, món nhà làm, một tô phở bò",
    })
    assert response.status_code == 200, response.text
    rice, banana, unknown, pho = response.json()
    assert (rice["food_id"], rice["calories"]) == ("com-trang", 195)
    assert rice["macros"] == {"protein_g": 4.04, "fat_g": 0.42, "carb_g": 42.26}
    assert rice["food"]["macros"] == {"protein_g": 2.69, "fat_g": 0.28, "carb_g": 28.17}
    assert (banana["amount_g"], banana["calories"]) == (80.5, 72)
    assert unknown["food_id"] is None and unknown["calories"] is None
    assert pho["food_id"] == "pho-thit" and pho["portion_text"] == "một tô"
    assert pho["amount_g"] is None and pho["calories"] is None
    assert pho["macros"] is None and pho["food"]["macros"]["protein_g"] > 0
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


# nnkienn: kiểm ảnh loại metadata, đầu ra model qua schema và không tự ghi nhật ký
@pytest.mark.anyio
async def test_photo_recognition_requires_review(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    image = Image.new("RGB", (16, 16))
    exif = image.getexif()
    exif[270] = "private test metadata"
    data = BytesIO()
    image.save(data, format="JPEG", exif=exif)
    headers = {**headers, "Content-Type": "image/jpeg"}
    state = client._transport.app.state
    weight_url = "/weight-logs/recognition/photo"
    meal_url = "/meals/recognition/photo"
    unavailable = await client.post(weight_url, headers=headers, content=data.getvalue())
    assert unavailable.status_code == 503

    model = FakeLLM(
        '{"names":["chuối","món lạ"]}', '{"weight_kg":77.4}', '{"names":["chuối"],"calories":90}',
    )
    state.food_tracking_vision = model
    assert (await client.post(meal_url, headers=headers, content=b"bad image")).status_code == 422
    meal = await client.post(meal_url, headers=headers, content=data.getvalue())
    banana, unknown = meal.json()
    assert banana["food_id"] == "chuoi" and banana["calories"] is None
    assert banana["macros"] is None and banana["food"]["macros"]["carb_g"] == 22.84
    assert unknown["food_id"] is None
    weight = await client.post(weight_url, headers=headers, content=data.getvalue())
    assert weight.json() == {"weight_kg": 77.4}
    assert (await client.get("/weight-logs", headers=headers)).json() == []
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0
    malformed = await client.post(meal_url, headers=headers, content=data.getvalue())
    assert malformed.status_code == 503
    meal_call, weight_call, invalid_call = model.calls
    assert "Kho tham chiếu:" in meal_call.prompt and "Chuối tươi" in meal_call.prompt
    assert "mặt cân" in weight_call.system
    assert invalid_call.prompt == meal_call.prompt
    for call in model.calls:
        assert call.image is not None
        with Image.open(BytesIO(call.image)) as cleaned:
            assert cleaned.format == "JPEG" and not cleaned.getexif()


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

    for path in ("/weight-logs/recognition/photo", "/meals/recognition/photo"):
        for headers, status in ((unverified, 403), (missing_health, 409)):
            response = await client.post(
                path, headers={**headers, "Content-Type": "image/jpeg"}, content=body(),
            )
            assert response.status_code == status
    assert calls == []
