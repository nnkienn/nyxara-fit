from uuid import uuid4

import httpx
import pytest

from app.infrastructure.adapters.meals.open_food_facts import OpenFoodFacts

MOBILE = {"X-Client": "mobile"}
BARCODE = "3017620422003"
MANUAL = {
    "source": "manual", "name": "Nhãn mẫu", "reference_kcal": 101, "unit": "g", "amount": 150,
}


# nnkienn: tạo hai tài khoản giả lập để kiểm quyền thực qua API
async def sign_in(client, mailbox, *, verify=True):
    credentials = {"email": f"meal-{uuid4().hex}@example.org", "password": "MealTest-9876321!"}
    response = await client.post("/auth/register", json=credentials, headers=MOBILE)
    assert response.status_code == 202
    if verify:
        verified = await client.post("/auth/verify-email", headers=MOBILE, json={
            "registration_id": response.json()["registration_id"], "code": mailbox.code(),
        })
        assert verified.status_code == 204
    session = await client.post("/auth/login", headers=MOBILE, json=credentials)
    assert session.status_code == 200
    data = session.json()
    return data["profile_id"], {"Authorization": f"Bearer {data['access_token']}"}


# nnkienn: khởi tạo hồ sơ tổng hợp và giữ ngữ nghĩa đồng ý xử lý dữ liệu
async def prepare_health(client, profile_id, headers):
    root = f"/profiles/{profile_id}"
    status = await client.get(root + "/health", headers=headers)
    assert (await client.put(root + "/health-consent", headers=headers, json={
        "version": status.json()["consent_version"],
    })).status_code == 204
    assert (await client.put(root + "/health", headers=headers, json={
        "sex": "male", "birth_date": "1998-01-10", "height_cm": 170, "weight_kg": 78,
        "activity_level": "light", "goal": "maintain", "setting": "home", "equipment": [],
        "painful_joints": [], "level": 1, "sessions_per_week": 3,
    })).status_code == 204


# nnkienn: chạy bản nháp, xác nhận, phạm vi chính chủ và tổng theo ngày
@pytest.mark.anyio
async def test_meal_confirmation_and_daily_total(auth_case):
    client, mailbox, _ = auth_case
    profile_id, headers = await sign_in(client, mailbox)
    _, unverified = await sign_in(client, mailbox, verify=False)
    rejected = await client.post("/meals/drafts", headers=unverified, json={"items": [MANUAL]})
    assert rejected.status_code == 403
    assert (await client.get("/meals/today", headers=headers)).status_code == 409
    await prepare_health(client, profile_id, headers)

    draft = await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})
    assert draft.status_code == 201, draft.text
    meal = draft.json()
    assert meal["calories"] == 152 and meal["confirmed_at"] is None
    assert (await client.get("/meals/today", headers=headers)).json()["consumed_calories"] == 0
    url = f"/meals/{meal['id']}/confirmation"
    other_id, other = await sign_in(client, mailbox)
    await prepare_health(client, other_id, other)
    assert (await client.put(url, headers=other)).status_code == 404
    assert (await client.delete(f"/meals/{meal['id']}", headers=other)).status_code == 204
    first = await client.put(url, headers=headers)
    assert first.status_code == 200, first.text
    assert (await client.put(url, headers=headers)).json() == first.json()
    page = (await client.get("/meals/today?offset=1", headers=headers)).json()
    assert page["consumed_calories"] == 152
    assert page["remaining_calories"] == page["calorie_target"] - 152
    assert page["total"] == 1 and page["meals"] == []
    assert (await client.delete(f"/meals/{meal['id']}", headers=headers)).status_code == 204
    assert (await client.get("/meals/today", headers=headers)).json()["consumed_calories"] == 0


# nnkienn: kiểm mã sai và dữ liệu nguồn tránh gán kcal 100 g thành một khẩu phần
@pytest.mark.anyio
async def test_barcode_adapter_uses_serving(auth_case):
    client, mailbox, _ = auth_case
    profile_id, headers = await sign_in(client, mailbox)
    await prepare_health(client, profile_id, headers)
    state = client._transport.app.state
    product = {
        "product_name": "Sản phẩm mẫu", "serving_size": "15 g",
        "nutriments": {"energy-kcal_serving": 80, "energy-kcal_100g": 533},
    }

    # nnkienn: mô phỏng đúng hợp đồng HTTP của Open Food Facts
    def lookup(request):
        assert request.url.path == f"/api/v2/product/{BARCODE}.json"
        return httpx.Response(200, json={"status": 1, "product": product})

    async with httpx.AsyncClient(
        base_url="https://example.org", transport=httpx.MockTransport(lookup)
    ) as off:
        state.food_catalog = OpenFoodFacts(off)
        invalid = await client.get("/foods/barcodes/3017620422004", headers=headers)
        assert invalid.status_code == 422
        result = await client.get(f"/foods/barcodes/{BARCODE}", headers=headers)
        assert result.status_code == 200, result.text
        assert result.json()["kcal"] == 80 and result.json()["unit"] == "serving"
        draft = await client.post("/meals/drafts", headers=headers, json={
            "items": [
                MANUAL, {"source": "barcode", "barcode": BARCODE, "unit": "serving", "amount": 0.5}
            ]
        })
        assert draft.status_code == 201, draft.text
        meal = draft.json()
        assert meal["calories"] == 192
        assert meal["items"][1]["food"]["barcode"] == BARCODE
        del product["nutriments"]["energy-kcal_serving"]
        assert (await client.get(f"/foods/barcodes/{BARCODE}", headers=headers)).status_code == 422
        confirmed = await client.put(f"/meals/{meal['id']}/confirmation", headers=headers)
        assert confirmed.status_code == 200 and confirmed.json()["calories"] == 192
        product["product_quantity_unit"] = "ml"
        by_volume = await client.get(f"/foods/barcodes/{BARCODE}", headers=headers)
        assert by_volume.status_code == 200
        assert by_volume.json()["unit"] == "ml" and by_volume.json()["reference_amount"] == 100
