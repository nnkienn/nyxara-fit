import json
from hashlib import sha256
from io import BytesIO
from uuid import UUID, uuid4
from zipfile import ZipFile

import httpx
import pytest
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession
from test_food_tracking import photo_decision, photo_observation
from test_meals import prepare_health, sign_in

from app.application.prompts.dish_estimates import DISH_ANALYSIS_V1
from app.domain.auth.accounts import Actor
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.api.auth_dependencies import current_actor
from app.presentation.api.main import create_app, lifespan
from app.presentation.cli.seed_usda import download, read_release, seed


# nnkienn: vector thử nhỏ, cùng chiều khi seed và tìm
class TestEmbedder:
    __test__ = False

    # nnkienn: dùng vector cố định để thứ tự hòa điểm theo fdc_id
    async def embed(self, texts):
        return [[1.0, 1.0, 0.0] for _ in texts]


# nnkienn: tra món lạ, đo, xác nhận riêng và chỉ công bố sau khi đủ lượt duyệt
@pytest.mark.anyio
async def test_estimate_cache_and_admin_review(auth_case):
    client, mail, connection = auth_case
    app = client._transport.app
    state = app.state
    state.food_search.embedder = TestEmbedder()
    embedding_model = "fake-e7"
    state.settings = state.settings.model_copy(update={"llm_embedding_model": embedding_model})
    records = [
        {"fdc_id": key, "name": f"Ingredient {key}", "release": "fixture",
         "kcal": 200.0, "protein_g": 10.0, "fat_g": 5.0, "carb_g": 20.0}
        for key in range(991001, 991006)
    ]
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed(db, records, TestEmbedder(), embedding_model)

    grams = iter((50, 100, 150))

    # nnkienn: model giả trả theo loại prompt để ba lần đo có thể xen kẽ
    def estimate_response(call):
        if call.system == DISH_ANALYSIS_V1:
            return json.dumps({
                "dish_class": "solid",
                "ingredients": [{"name": "sample", "grams": next(grams)}],
            })
        return '{"0":991001}'

    model = FakeLLM(*([estimate_response] * 6))
    state.llm = model
    people = []
    for _ in range(5):
        profile, headers = await sign_in(client, mail)
        await prepare_health(client, profile, headers)
        people.append((profile, headers))

    headers = people[0][1]
    first = await client.post("/meals/estimate", json={"name": "Chả mẫu"}, headers=headers)
    assert first.status_code == 200, first.text
    data = first.json()
    assert data["item"]["food"]["nutrition_source"] == "ai_estimate"
    assert data["item"]["calories"] == 200 and data["estimate"]["error"]["low_confidence"]
    assert len(model.calls) == 6 and len(json.loads(model.calls[0].prompt)["examples"]) == 3
    cached = await client.post("/meals/estimate", json={"name": "cha mau"}, headers=people[1][1])
    assert cached.json() == data and len(model.calls) == 6
    export = await client.get(f"/profiles/{people[0][0]}/data", headers=headers)
    calls = [row for row in export.json()["ai_calls"] if row["flow"] == "estimate"]
    assert len(calls) == 6 and len({row["request_id"] for row in calls}) == 1
    assert all(row["outcome"] == "ok" and row["cost_usd"] is None for row in calls)
    assert sum(row["prompt_version"] == "dish_usda_match_v2" for row in calls) == 3

    # nnkienn: mã ngoài enum luôn dẫn đến nhập tay, kể cả khi các lần đo chạy song song
    def invalid_response(call):
        if call.system == DISH_ANALYSIS_V1:
            return '{"dish_class":"solid","ingredients":[{"name":"sample","grams":100}]}'
        return '{"0":8}'

    unavailable = FakeLLM(*([invalid_response] * 12))
    state.llm = unavailable
    missing = await client.post("/meals/estimate", json={"name": "Canh mẫu"}, headers=headers)
    assert missing.json()["status"] == "manual"
    state.llm = model
    key = data["estimate"]["id"]
    admin = "/admin/dish-candidates"
    assert (await client.get(admin, headers=headers)).status_code == 403

    # nnkienn: luôn dùng cùng luồng lựa chọn, không nạp calo từ test client
    async def save(person, amount):
        response = await client.post("/meals/log/selection", headers=person[1], json={
            "items": [{"source": "ai_estimate", "estimate_id": key, "amount": amount}],
        })
        assert response.status_code == 200, response.text

    for person, amount in zip(people[:4], (100, 90, 110, 120), strict=True):
        await save(person, amount)
    await save(people[0], 80)
    await save(people[4], 49)
    own = await client.post("/meals/estimate", json={"name": "Chả mẫu"}, headers=headers)
    assert own.json()["item"]["amount"] == 80
    known_path = "/dishes/approved-" + UUID(key).hex
    assert (await client.get(known_path, headers=headers)).status_code == 404

    # nnkienn: cấp actor quản trị đã xác minh 2FA cho luồng kiểm duyệt
    async def admin_actor():
        return Actor(uuid4(), uuid4(), UUID(people[0][0]), True, frozenset(), True, "admin", True)

    app.dependency_overrides[current_actor] = admin_actor
    try:
        assert (await client.get("/admin/missing-dishes", headers=headers)).json() == [
            {"name": "cha mau", "profile_count": 5, "count_7d": 6, "count_30d": 6},
        ]
        assert (await client.get(admin, headers=headers)).json() == []
        for decision in (True, False):
            blocked = await client.put(f"{admin}/{key}", headers=headers, json={
                "approved": decision,
            })
            assert blocked.status_code == 404
            assert "chưa đủ lượt" in blocked.json()["detail"]
    finally:
        app.dependency_overrides.pop(current_actor)
    await save(people[4], 150)
    worker = create_app()
    async with lifespan(worker):
        # Hai app có bộ nhớ riêng, dùng cùng DB của test để rollback dữ liệu.
        worker.state.session_factory = state.session_factory
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=worker), base_url="https://testserver",
        ) as reader:
            assert (await reader.get(known_path, headers=headers)).status_code == 404
            before = (await reader.get("/dishes/catalog", headers=headers)).json()
            vision = FakeLLM(
                photo_observation("Chả mẫu"),
                json.dumps({"items": [photo_decision("other")]}),
                photo_observation("Chả mẫu"),
                json.dumps({"items": [
                    photo_decision(known_path.removeprefix("/dishes/"), factor=1),
                ]}),
            )
            worker.state.food_tracking_vision = vision
            image = BytesIO()
            Image.new("RGB", (8, 8)).save(image, format="PNG")
            photo = {"headers": {**headers, "Content-Type": "image/png"},
                     "content": image.getvalue()}
            first_photo = await reader.post("/meals/log/photo", **photo)
            assert first_photo.json()["suggestions"][0]["dish_id"] is None

            app.dependency_overrides[current_actor] = admin_actor
            try:
                waiting = (await client.get(admin, headers=headers)).json()
                assert len(waiting) == 1 and waiting[0]["profile_count"] == 5
                assert waiting[0]["median_grams"] == 110
                reviewed = await client.put(f"{admin}/{key}", headers=headers,
                                            json={"approved": True})
                assert (await client.get("/admin/missing-dishes", headers=headers)).json() == []
                assert reviewed.status_code == 200 and reviewed.json()["status"] == "approved"
                assert (await client.get(admin, headers=headers)).json() == []
            finally:
                app.dependency_overrides.pop(current_actor)

            published = await reader.get(known_path, headers=headers)
            assert published.status_code == 200 and published.json()["name_vi"] == "Chả mẫu"
            after = (await reader.get("/dishes/catalog", headers=headers)).json()
            assert after["version"] != before["version"]
            assert published.json()["id"] in {dish["id"] for dish in after["dishes"]}
            assert (await client.get("/dishes/catalog", headers=headers)).json() == after
            quote = await reader.post("/meals/estimate", json={"name": "Chả mẫu"}, headers=headers)
            assert quote.json()["item"]["food"]["nutrition_source"] == "dish_catalog"
            assert quote.json()["item"]["calories"] == 220
            next_photo = await reader.post("/meals/log/photo", **photo)
            assert next_photo.json()["suggestions"][0]["dish_id"] == published.json()["id"]
            assert len(vision.calls) == 4



# nnkienn: giữ gram từ ảnh thay vì đoán công thức theo tên và cách ly hai hồ sơ
@pytest.mark.anyio
async def test_photo_estimate_uses_observed_grams(auth_case):
    client, mail, connection = auth_case
    state = client._transport.app.state
    state.food_search.embedder = TestEmbedder()
    embedding_model = "fake-photo"
    state.settings = state.settings.model_copy(update={"llm_embedding_model": embedding_model})
    async with AsyncSession(connection, join_transaction_mode="create_savepoint") as db, db.begin():
        await seed(db, [{
            "fdc_id": 991101, "name": "Cooked sample", "release": "fixture",
            "kcal": 200.0, "protein_g": 10.0, "fat_g": 5.0, "carb_g": 20.0,
        }], TestEmbedder(), embedding_model)
    person, headers = await sign_in(client, mail)
    other, other_headers = await sign_in(client, mail)
    await prepare_health(client, person, headers)
    await prepare_health(client, other, other_headers)
    observed = json.loads(photo_observation("Món mẫu"))
    observed["items"][0]["ingredients"] = [
        {"name": "Cooked sample", "grams": 100, "min_grams": 70, "max_grams": 135},
    ]

    # nnkienn: chỉ truy xuất từ tên nguyên liệu chín đã đọc trong ảnh
    def identify(call):
        assert call.image is None
        assert json.loads(call.prompt)["0"] == {
            "ingredient": "Cooked sample", "options": {"991101": "Cooked sample"},
        }
        return '{"0":991101}'

    vision = FakeLLM(
        json.dumps(observed), json.dumps({"items": [photo_decision("other", confidence="low")]}),
        '{"0":null}', identify,
        json.dumps(observed), json.dumps({"items": [photo_decision("other")]}),
        '{"0":null}', '{"0":null}',
    )
    state.food_tracking_vision = vision
    image = BytesIO()
    Image.new("RGB", (12, 12)).save(image, format="PNG")

    # nnkienn: tải cùng byte ảnh từ hai hồ sơ để kiểm cache và mã phiên
    async def upload(request_headers):
        response = await client.post("/meals/log/photo", content=image.getvalue(),
                                     headers={**request_headers, "Content-Type": "image/png"})
        assert response.status_code == 200, response.text
        return response.json()

    review = await upload(headers)
    item = review["suggestions"][0]
    assert item["photo"]["question"] == "portion" and item["calories"] is None
    address = {"photo_review_id": review["photo_review_id"],
               "photo_item_id": item["photo"]["item_id"]}
    denied = await client.post("/meals/estimate", json=address, headers=other_headers)
    assert denied.status_code == 404
    quoted = await client.post("/meals/estimate", json=address, headers=headers)
    assert quoted.status_code == 200, quoted.text
    data = quoted.json()
    assert data["estimate"] is None and data["item"]["calories"] == 200
    assert data["item"]["estimate_error"]["min_kcal"] == 140
    assert data["item"]["estimate_error"]["max_kcal"] == 270
    adjusted = await client.post(
        "/meals/estimate", json={**address, "amount": 120}, headers=headers,
    )
    assert adjusted.json()["item"]["estimate_error"]["max_kcal"] == 324
    assert len(vision.calls) == 4

    # Mã ước tính chéo hồ sơ không tra được, nhãn ảnh chỉ lưu trong bản nháp của chính chủ.
    draft_input = {"items": [{"source": "photo_estimate", "amount": 120,
                              "estimate_id": data["photo_estimate_id"]}]}
    denied_draft = await client.post("/meals/drafts", headers=other_headers, json=draft_input)
    assert denied_draft.status_code == 422
    draft = await client.post("/meals/drafts", headers=headers, json=draft_input)
    assert draft.status_code == 201, draft.text
    assert draft.json()["calories"] == 240 and draft.json()["items"][0]["estimate_id"] is None
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    separate = await upload(other_headers)
    assert len(vision.calls) == 6
    assert separate["suggestions"][0]["photo"]["item_id"] != address["photo_item_id"]
    rejected = await client.post("/meals/estimate", headers=other_headers, json={
        "photo_review_id": separate["photo_review_id"],
        "photo_item_id": separate["suggestions"][0]["photo"]["item_id"],
    })
    assert rejected.status_code == 200 and rejected.json()["status"] == "manual"
    await state.photo_cache.clear_profile(UUID(person))
    assert (await client.post("/meals/estimate", json=address, headers=headers)).status_code == 404
    saved = await state.photo_cache.photo_estimate(UUID(person), UUID(data["photo_estimate_id"]))
    assert saved is None
    other_review = UUID(separate["photo_review_id"])
    assert await state.photo_cache.photo_review(UUID(other), other_review)


# nnkienn: kiểm checksum trước khi đọc bản phát hành mẫu, giữ bản ghi thiếu chất
@pytest.mark.anyio
async def test_usda_release_checksum_and_records(tmp_path):
    original = tmp_path / "fixture.zip"
    with ZipFile(original, "w") as archive:
        archive.writestr("surveyDownload.json", json.dumps({
            "SurveyFoods": [{
                "fdcId": 42, "description": "Fixture",
                "foodNutrients": [{"nutrient": {"id": 1008}, "amount": 125}],
            }],
        }))
    body = original.read_bytes()
    mock = httpx.MockTransport(lambda request: httpx.Response(200, content=body))
    verified = tmp_path / "verified.zip"
    async with httpx.AsyncClient(transport=mock) as client:
        with pytest.raises(ValueError, match="Checksum USDA"):
            await download(client, "https://example.invalid/release", "0" * 64, verified)
        await download(
            client, "https://example.invalid/release", sha256(body).hexdigest(), verified,
        )
    assert read_release(verified, "fixture") == [{
        "fdc_id": 42, "name": "Fixture", "release": "fixture", "kcal": 125.0,
        "protein_g": None, "fat_g": None, "carb_g": None,
    }]
