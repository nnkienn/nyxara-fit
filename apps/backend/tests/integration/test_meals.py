from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.nutrition import meals as meal_application
from app.domain.auth.accounts import Actor
from app.infrastructure.adapters.meals.models import dishes, meal_logs
from app.infrastructure.adapters.meals.open_food_facts import OpenFoodFacts
from app.presentation.api.auth_dependencies import current_actor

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


# nnkienn: nhật ký vẫn đọc và ghi được khi lần cân mới làm mục tiêu giảm mỡ mất hiệu lực
@pytest.mark.anyio
async def test_today_meals_without_safe_target(auth_case):
    client, mailbox, _ = auth_case
    profile_id, headers = await sign_in(client, mailbox)
    await prepare_health(client, profile_id, headers)
    health_url = f"/profiles/{profile_id}/health"
    health = (await client.get(health_url, headers=headers)).json()["health"]
    health["goal"] = "lose_fat"
    assert (await client.put(health_url, headers=headers, json=health)).status_code == 204
    url = "/meals/today?limit=10&offset=0"
    initial = (await client.get(url, headers=headers)).json()
    assert initial["calorie_target"] > 0
    weight_url = f"/weight-logs/{initial['day']}"
    weighed = await client.put(weight_url, headers=headers, json={"weight_kg": 49})
    assert weighed.status_code == 201

    denied = await client.get(f"/targets/{profile_id}", headers=headers)
    assert denied.status_code == 422
    today = await client.get("/meals/today?day=2026-12-15&limit=10&offset=0", headers=headers)
    assert today.status_code == 200, today.text
    assert today.json()["day"] == initial["day"]
    assert today.json()["target_status"] == "unsafe_goal"
    assert "calorie_target" not in today.json() and "macro_targets" not in today.json()
    logged = await client.post("/meals/log/selection", headers=headers, json={"items": [MANUAL]})
    assert logged.status_code == 200 and logged.json()["status"] == "saved"
    assert logged.json()["remaining_calories"] is None
    current = (await client.get(url, headers=headers)).json()
    assert current["total"] == 1 and current["consumed_calories"] == 152
    assert current["meals"] == [logged.json()["meal"]]
    assert current["groups"][0]["calories"] == 152
    assert (await client.get("/meals/rescue", headers=headers)).json()["show"] is False

    week = await client.get(f"/profiles/{profile_id}/weekly-summary", headers=headers)
    assert week.status_code == 200
    nutrition = week.json()["nutrition"]
    point = next(p for p in nutrition["days"] if p["day"] == initial["day"])
    assert point["status"] == "unsafe_goal" and point["calorie_target"] is None
    assert point["consumed_calories"] == 152 and nutrition["days_logged"] == 1
    assert (await client.delete(weight_url, headers=headers)).status_code == 204
    restored = (await client.get(url, headers=headers)).json()
    assert restored["remaining_calories"] == initial["calorie_target"] - 152


# nnkienn: chạy bản nháp, xác nhận, phạm vi chính chủ và tổng theo ngày
@pytest.mark.anyio
async def test_meal_confirmation_and_daily_total(auth_case, monkeypatch):
    # nnkienn: kiểm khung trưa bằng một mốc UTC cố định
    class LunchTime(datetime):
        # nnkienn: dùng 10:45 theo giờ mặc định của hồ sơ
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 10, 3, 45, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(meal_application, "datetime", LunchTime)
    client, mailbox, db = auth_case
    profile_id, headers = await sign_in(client, mailbox)
    _, unverified = await sign_in(client, mailbox, verify=False)
    rejected = await client.post("/meals/drafts", headers=unverified, json={"items": [MANUAL]})
    assert rejected.status_code == 403
    assert (await client.get("/meals/today", headers=headers)).status_code == 409
    await prepare_health(client, profile_id, headers)

    item = {**MANUAL, "reference_macros": {"protein_g": 4.25, "fat_g": 0}}
    invalid = await client.post("/meals/drafts", headers=headers, json={
        "items": [{**item, "reference_macros": {"protein_g": 101}}],
    })
    assert invalid.status_code == 422
    draft = await client.post("/meals/drafts", headers=headers, json={"items": [item]})
    assert draft.status_code == 201, draft.text
    meal = draft.json()
    assert meal["calories"] == 152 and meal["confirmed_at"] is None
    assert meal["macros"] == {"protein_g": 6.38, "fat_g": 0, "carb_g": None}
    before = (await client.get("/meals/today", headers=headers)).json()
    assert before["consumed_calories"] == 0
    assert before["consumed_macros"] == {"protein_g": 0, "fat_g": 0, "carb_g": 0}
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
    assert page["consumed_macros"] == meal["macros"]
    assert page["remaining_macros"]["fat_g"] == page["macro_targets"]["fat_g"]
    assert page["remaining_macros"]["carb_g"] is None
    assert page["groups"] == [{"meal_type": None, "calories": 152, "count": 1}]

    # nnkienn: loại bữa được lưu và tổng nhóm xếp theo thứ tự trong ngày, chưa phân loại cuối
    assert (await client.post("/meals/drafts", headers=headers, json={
        "items": [MANUAL], "meal_type": "brunch",
    })).status_code == 422
    lunch = (await client.post("/meals/drafts", headers=headers, json={
        "items": [MANUAL], "meal_type": "lunch",
    })).json()
    assert lunch["meal_type"] == "lunch"
    confirmed = await client.put(f"/meals/{lunch['id']}/confirmation", headers=headers)
    assert confirmed.status_code == 200
    grouped = (await client.get("/meals/today?limit=1", headers=headers)).json()
    assert grouped["groups"] == [
        {"meal_type": "lunch", "calories": 152, "count": 1},
        {"meal_type": None, "calories": 152, "count": 1},
    ]
    assert not (await client.get("/meals/rescue", headers=headers)).json()["show"]
    assert (await client.delete(f"/meals/{lunch['id']}", headers=headers)).status_code == 204
    rescue = await client.get("/meals/rescue", headers=headers)
    assert rescue.status_code == 200
    assert rescue.json()["show"] and rescue.json()["window"]["meal_type"] == "lunch"
    assert 1 <= len(rescue.json()["suggestions"]) <= 3
    await client.patch(f"/profiles/{profile_id}", headers=headers, json={"ui_mode": "simple"})
    assert not (await client.get("/meals/rescue", headers=headers)).json()["show"]
    await client.patch(f"/profiles/{profile_id}", headers=headers, json={"ui_mode": "standard"})
    hidden = await client.post("/meals/rescue/dismiss", headers=headers)
    assert hidden.json() == {"enabled": True, "hidden_today": True}
    assert not (await client.get("/meals/rescue", headers=headers)).json()["show"]
    disabled = await client.put(
        "/meals/rescue/preferences", headers=headers, json={"enabled": False},
    )
    assert disabled.json() == {"enabled": False, "hidden_today": True}
    assert (await client.get("/meals/rescue", headers=other)).json()["preferences"]["enabled"]
    trend = await client.get("/weight-logs/trend", headers=headers)
    assert trend.status_code == 200
    assert set(trend.json()) == {"latest", "day_change_kg", "trend_kg", "fluctuation"}

    # nnkienn: một bữa lưu từ schema cũ không có macro trong bản chụp nhãn
    legacy = meal["items"][0]
    del legacy["macros"], legacy["food"]["macros"]
    async with (
        AsyncSession(db, join_transaction_mode="create_savepoint") as session,
        session.begin(),
    ):
        await session.execute(update(meal_logs).where(meal_logs.c.id == UUID(meal["id"]))
                              .values(items=[legacy], macros={}))
    old_page = (await client.get("/meals/today", headers=headers)).json()
    unknown = {"protein_g": None, "fat_g": None, "carb_g": None}
    assert old_page["consumed_macros"] == old_page["meals"][0]["items"][0]["macros"] == unknown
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
        "nutriments": {
            "energy-kcal_serving": 80, "energy-kcal_100g": 533,
            "proteins_serving": 1.2, "fat_serving": "unknown", "carbohydrates_serving": 8.2,
            "proteins_100g": 8, "fat_100g": 34, "carbohydrates_100g": 54,
        },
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
        assert result.json()["macros"] == {"protein_g": 1.2, "fat_g": None, "carb_g": 8.2}
        draft = await client.post("/meals/drafts", headers=headers, json={
            "items": [
                MANUAL, {"source": "barcode", "barcode": BARCODE, "unit": "serving", "amount": 0.5}
            ]
        })
        assert draft.status_code == 201, draft.text
        meal = draft.json()
        assert meal["calories"] == 192
        assert meal["items"][1]["food"]["barcode"] == BARCODE
        assert [item["food"]["nutrition_source"] for item in meal["items"]] == ["manual", "barcode"]
        assert meal["items"][1]["macros"] == {"protein_g": 0.6, "fat_g": None, "carb_g": 4.1}
        del product["nutriments"]["energy-kcal_serving"]
        assert (await client.get(f"/foods/barcodes/{BARCODE}", headers=headers)).status_code == 422
        confirmed = await client.put(f"/meals/{meal['id']}/confirmation", headers=headers)
        assert confirmed.status_code == 200 and confirmed.json()["calories"] == 192
        assert confirmed.json()["items"] == meal["items"]
        product["product_quantity_unit"] = "ml"
        by_volume = await client.get(f"/foods/barcodes/{BARCODE}", headers=headers)
        assert by_volume.status_code == 200
        assert by_volume.json()["unit"] == "ml" and by_volume.json()["reference_amount"] == 100
        assert by_volume.json()["macros"] == {"protein_g": 8, "fat_g": 34, "carb_g": 54}


# nnkienn: một hồ sơ hết lượt riêng không lấy mất hạn mức chung của hồ sơ khác
@pytest.mark.anyio
async def test_barcode_limits_profile_before_shared_quota(auth_case, monkeypatch):
    client, mailbox, _ = auth_case
    profile, first = await sign_in(client, mailbox)
    _, second = await sign_in(client, mailbox)
    _, third = await sign_in(client, mailbox)
    await prepare_health(client, profile, first)
    state = client._transport.app.state
    limiter = state.auth_limiter
    reserve = limiter.reserve
    namespace = uuid4().hex
    test_keys = set()

    # nnkienn: chạy Lua thật trên các khóa Redis dành riêng cho ca kiểm thử
    async def isolated_reserve(*, keys, args):
        isolated_keys = [f"{namespace}:{key}" for key in keys]
        test_keys.update(isolated_keys)
        return await reserve(keys=isolated_keys, args=args)

    monkeypatch.setattr(limiter, "reserve", isolated_reserve)
    calls = []

    # nnkienn: đếm lượt thực sự đi ra nguồn mã vạch
    def lookup(request):
        calls.append(request)
        return httpx.Response(200, json={"status": 1, "product": {
            "product_name": "Nhãn mẫu", "product_quantity_unit": "g",
            "nutriments": {"energy-kcal_100g": 100},
        }})

    barcode_url = f"/foods/barcodes/{BARCODE}"
    try:
        async with httpx.AsyncClient(
            base_url="https://example.org", transport=httpx.MockTransport(lookup),
        ) as off:
            state.food_catalog = OpenFoodFacts(off)
            for _ in range(6):
                assert (await client.get(barcode_url, headers=first)).status_code == 200
            limited = await client.get(barcode_url, headers=first)
            assert limited.status_code == 429 and limited.headers["Retry-After"] == "60"
            draft = await client.post("/meals/drafts", headers=first, json={
                "items": [{"source": "barcode", "barcode": BARCODE, "unit": "g", "amount": 100}],
            })
            assert draft.status_code == 429
            for _ in range(6):
                assert (await client.get(barcode_url, headers=second)).status_code == 200
            assert (await client.get(barcode_url, headers=third)).status_code == 429
            assert len(calls) == 12
    finally:
        if test_keys:
            await limiter.redis.delete(*test_keys)


# nnkienn: xuất đủ khẩu phần và thử gửi lại cùng mã trên hai hồ sơ độc lập
@pytest.mark.anyio
async def test_offline_dish_catalog_and_meal_retry(auth_case):
    client, mailbox, db = auth_case
    assert await db.scalar(select(func.count()).select_from(dishes)) == 10
    profile_id, headers = await sign_in(client, mailbox)
    other_id, other = await sign_in(client, mailbox)
    await prepare_health(client, profile_id, headers)
    await prepare_health(client, other_id, other)
    catalog = (await client.get("/dishes/catalog", headers=headers)).json()
    assert len(catalog["version"]) == 64 and len(catalog["dishes"]) == 10
    assert (await client.get("/dishes/catalog", headers=other)).json() == catalog
    item = {"dish_id": "trung-chien", "size": "small", "quantity": 1}
    payload = {"client_id": str(uuid4()), "items": [item]}
    created = (await client.post("/meals/log/selection", headers=headers, json=payload)).json()
    assert created["meal"]["calories"] == 87
    payload["items"] = [{**item, "size": "large"}]
    retry = (await client.post("/meals/log/selection", headers=headers, json=payload)).json()
    assert retry["meal"] == created["meal"]
    independent = (await client.post("/meals/log/selection", headers=other, json=payload)).json()
    assert independent["meal"]["id"] != created["meal"]["id"]
    assert independent["meal"]["calories"] == 150
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 1



# nnkienn: bữa vượt ngưỡng cần đồng ý rõ và lần xác nhận nháp kiểm lại tổng ngày
@pytest.mark.anyio
async def test_meal_unusual_amount_requires_acknowledgement(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    url = "/meals/log/selection"
    dense = {**MANUAL, "reference_kcal": 1000, "amount": 300}
    payload = {"items": [dense], "client_id": str(uuid4())}
    warning = await client.post(url, headers=headers, json=payload)
    assert warning.status_code == 409
    assert warning.json()["code"] == "meal_confirmation_required"
    assert warning.json()["warnings"][0]["code"] == "item_over_2000"
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0
    assert (await client.post(url, headers=headers, json={
        **payload, "confirm_unusual": True,
    })).status_code == 200
    draft = await client.post("/meals/drafts", headers=headers, json={
        "items": [{**dense, "amount": 200}],
    })
    assert draft.status_code == 201
    next_meal = await client.post(url, headers=headers, json={"items": [MANUAL]})
    assert next_meal.status_code == 200
    confirm = f"/meals/{draft.json()['id']}/confirmation"
    warning = await client.put(confirm, headers=headers)
    assert warning.status_code == 409
    assert warning.json()["warnings"][0]["code"] == "day_over_5000"
    assert (await client.put(confirm + "?confirm_unusual=true", headers=headers)).status_code == 200


# nnkienn: kiểm quyền, thử lại, ăn lại và xóa bữa yêu thích
@pytest.mark.anyio
async def test_meal_favorites(auth_case):
    client, mailbox, _ = auth_case
    owner, headers = await sign_in(client, mailbox)
    await prepare_health(client, owner, headers)
    other, foreign = await sign_in(client, mailbox)
    await prepare_health(client, other, foreign)
    meal = (await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})).json()
    url = f"/meals/{meal['id']}"
    star = url + "/favorite"
    assert (await client.put(star, headers=headers)).status_code == 409
    assert (await client.put(url + "/confirmation", headers=headers)).status_code == 200
    assert (await client.put(star, headers=foreign)).status_code == 404
    for _ in range(2):
        assert (await client.put(star, headers=headers)).status_code == 204
    assert (await client.delete(star, headers=foreign)).status_code == 404
    assert (await client.get("/meals/favorites", headers=foreign)).json() == []
    favorite, = (await client.get("/meals/favorites", headers=headers)).json()
    assert favorite["is_favorite"] and favorite["id"] == meal["id"]
    assert (await client.get("/meals/today", headers=headers)).json()["meals"] == [favorite]
    draft = (await client.post(url + "/repeat", headers=headers, json={})).json()
    assert draft["items"] == favorite["items"] and not draft["is_favorite"]
    assert draft["confirmed_at"] is None
    assert (await client.delete(star, headers=headers)).status_code == 204
    assert (await client.get("/meals/favorites", headers=headers)).json() == []
    await client.put(star, headers=headers)
    assert (await client.delete(url, headers=headers)).status_code == 204
    assert (await client.get("/meals/favorites", headers=headers)).json() == []


# nnkienn: nhãn theo khối lượng, thể tích và khẩu phần đều tính theo lượng đã ăn
@pytest.mark.anyio
async def test_label_portions(auth_case):
    client, mailbox, _ = auth_case
    owner, headers = await sign_in(client, mailbox)
    await prepare_health(client, owner, headers)
    items = [
        {**MANUAL, "unit": unit, "amount": amount,
         "reference_macros": {"protein_g": 6, "fat_g": 0, "carb_g": None}}
        for unit, amount in (("g", 50), ("ml", 50), ("serving", 0.5))
    ]
    draft = await client.post("/meals/drafts", headers=headers, json={"items": items})
    assert draft.status_code == 201
    for item in draft.json()["items"]:
        assert item["calories"] == 51
        assert item["macros"] == {"protein_g": 3, "fat_g": 0, "carb_g": None}


# nnkienn: phân biệt EAN-8 và UPC-E, giữ mã của nhãn nhập tay khi không có sản phẩm
@pytest.mark.anyio
async def test_scanned_barcodes(auth_case):
    client, mailbox, _ = auth_case
    owner, headers = await sign_in(client, mailbox)
    await prepare_health(client, owner, headers)
    looked_up = []

    # nnkienn: chỉ ghi mã giả của test vào bộ nhớ
    def missing(request):
        looked_up.append(request.url.path)
        return httpx.Response(404)

    async with httpx.AsyncClient(
        base_url="https://example.org", transport=httpx.MockTransport(missing),
    ) as off:
        client._transport.app.state.food_catalog = OpenFoodFacts(off)
        for raw, expected in (
            ("96385074", "96385074"), ("036000291452", "0036000291452"),
            ("04252614?upc_e=true", "0042100005264"), (BARCODE, BARCODE),
        ):
            response = await client.get("/foods/barcodes/" + raw, headers=headers)
            assert response.status_code == 404
            assert looked_up[-1] == f"/api/v2/product/{expected}.json"
        manual = {**MANUAL, "barcode": "04252614", "upc_e": True}
        draft = await client.post("/meals/drafts", headers=headers, json={"items": [manual]})
        food = draft.json()["items"][0]["food"]
        assert food["barcode"] == "0042100005264" and food["nutrition_source"] == "manual"
        assert len(looked_up) == 4


# nnkienn: chỉ đếm món ngoài kho đã xác nhận, không trả mã hồ sơ hay dữ liệu nhãn
@pytest.mark.anyio
async def test_missing_dishes(auth_case):
    client, mailbox, db = auth_case
    owner, headers = await sign_in(client, mailbox)
    await prepare_health(client, owner, headers)
    other, foreign = await sign_in(client, mailbox)
    await prepare_health(client, other, foreign)
    url = "/admin/missing-dishes"
    assert (await client.get(url, headers=headers)).status_code == 403
    first = {**MANUAL, "name": "Đậu - mẫu", "barcode": BARCODE}
    draft = (await client.post("/meals/drafts", headers=headers, json={"items": [first]})).json()
    for person, label, age in (
        (headers, first, 0), (headers, {**MANUAL, "name": "DAU  mau"}, 8),
        (foreign, first, 31), (foreign, MANUAL, 0),
        (headers, {**MANUAL, "name": "Chuối"}, 0),
        (headers, {**MANUAL, "name": "test@example.org"}, 0),
    ):
        saved = await client.post("/meals/log/selection", headers=person, json={"items": [label]})
        assert saved.status_code == 200
        key = UUID(saved.json()["meal"]["id"])
        if age:
            async with AsyncSession(db, join_transaction_mode="create_savepoint") as session:
                async with session.begin():
                    await session.execute(update(meal_logs).where(meal_logs.c.id == key).values(
                        confirmed_at=datetime.now(UTC) - timedelta(days=age),
                    ))
    assert draft["confirmed_at"] is None
    app = client._transport.app

    # nnkienn: kiểm cả yêu cầu xác thực hai bước của quản trị
    async def admin_actor():
        return Actor(uuid4(), uuid4(), UUID(owner), True, frozenset(), True, "admin", verified)

    app.dependency_overrides[current_actor] = admin_actor
    try:
        verified = False
        assert (await client.get(url, headers=headers)).status_code == 403
        verified = True
        result = await client.get(url, headers=headers)
        assert result.headers["cache-control"] == "no-store"
        expected = [
            {"name": "dau mau", "profile_count": 2, "count_7d": 1, "count_30d": 2},
            {"name": "nhan mau", "profile_count": 1, "count_7d": 1, "count_30d": 1},
        ]
        assert result.json() == expected
        assert (await client.get(url + "?limit=1", headers=headers)).json() == expected[:1]
        assert (await client.get(url + "?limit=0", headers=headers)).status_code == 422
    finally:
        app.dependency_overrides.pop(current_actor)
