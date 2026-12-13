import json
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from pydantic import SecretStr
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from test_health_profiles import PROFILE
from test_meals import prepare_health, sign_in
from test_plan_edits import WORKOUT, make_plan, step

from app.application.coach import reply_problems
from app.application.health import profile as health_profile
from app.application.nutrition.food_search import FoodSearch
from app.application.tracking.logs import TrackingService
from app.application.training import today_workout, training_plan
from app.config import FIXTURE_DIRECTORY
from app.domain.ports.llm import LLMUnavailable, ToolReply, ToolRequest
from app.domain.push import encode_push_key
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.infrastructure.adapters.push.push import public_push_key, send_reminder
from app.infrastructure.adapters.tracking.models import weigh_ins
from app.infrastructure.adapters.tracking.store import SQLTrackingStore
from app.presentation import worker

MONDAY = datetime(2026, 12, 7, 3, tzinfo=UTC)


# nnkienn: hiệp đã ghi đủ đi từ API buổi tập qua Postgres đến kê mức của tuần sau
@pytest.mark.anyio
async def test_plan_carries_progress_from_real_sets(auth_case, monkeypatch):
    date_now = MONDAY

    # nnkienn: cho phép dịch đồng hồ sang tuần tiếp theo trong cùng phiên
    class WorkoutClock(datetime):
        # nnkienn: cố định cả UTC và múi giờ địa phương trong ca kiểm thử
        @classmethod
        def now(cls, tz=None):
            return date_now.astimezone(tz)

    for module in (health_profile, today_workout, training_plan):
        monkeypatch.setattr(module, "datetime", WorkoutClock)
    client, _, headers, plan_url, _ = await make_plan(auth_case)
    ready = (await client.get(WORKOUT, headers=headers)).json()
    started = await step(client, headers, ready, "start")
    assert started.status_code == 200, started.text
    assert started.json()["exercise"]["needs_initial_load"]
    assert started.json()["exercise"]["previous_sets"] == []
    exercise_id = started.json()["exercise"]["exercise_id"]
    recorded = await step(client, headers, started.json(), "record_set", reps=8,
                          initial_load={"sets": 1, "rep_min": 6, "rep_max": 8})
    assert recorded.status_code == 200, recorded.text
    assert recorded.json()["exercise"]["sets"] == [{"reps": 8, "weight_kg": None}]
    assert not recorded.json()["exercise"]["needs_initial_load"]
    assert recorded.json()["remaining_sets"] == 0 and recorded.json()["primary_action"] == "next"
    progress = recorded.json()
    while progress["status"] in ("exercise", "rest"):
        next_item = await step(client, headers, progress, "next")
        assert next_item.status_code == 200, next_item.text
        progress = next_item.json()
    finished = await step(client, headers, progress, "finish", effort=2)
    assert finished.json()["status"] == "complete"
    date_now += timedelta(days=7)
    new = await client.post(plan_url, headers=headers)
    assert new.status_code == 200, new.text
    captured = [item for session in new.json()["sessions"] for item in session["items"]
                if item["exercise_id"] == exercise_id]
    assert captured and captured[0]["prescription"]["rep_max"] == 10
    assert captured[0]["load_reason"]
    change, = new.json()["load_changes"]
    assert change["exercise_id"] == exercise_id and change["previous"]["rep_max"] == 8
    assert change["decision"]["next"] == captured[0]["prescription"]
    assert change["decision"]["action"] == "increase"
    assert (await client.get(plan_url, headers=headers)).json()["load_changes"] == [change]

    current = (await client.get(WORKOUT, headers=headers)).json()
    active = (await step(client, headers, current, "start")).json()
    assert active["exercise"]["previous_sets"] == recorded.json()["exercise"]["sets"]
    assert active["exercise"]["load_reason"] == captured[0]["load_reason"]
    assert active["remaining_sets"] == 1 and not active["exercise"]["needs_initial_load"]
    preview = await client.post("/coach/messages", headers=headers,
                                json={"message": "Tôi đau vai"})
    assert preview.json()["status"] == "review", preview.text
    pain = preview.json()["pain"]
    assert pain["exercise_id"] == active["exercise"]["exercise_id"] and pain["pain"] == "shoulder"
    stale = await step(client, headers, pain, "report_pain", pain=pain["pain"],
                       exercise_id="some-other-exercise")
    assert stale.status_code == 409
    accepted = await client.post(WORKOUT + "/actions", headers=headers,
                                 json={**pain, "action": "report_pain"})
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["revision"] == active["revision"] + 1


# nnkienn: job xét đúng hai cửa sổ cân, không cộng lặp, mục tiêu dùng chung hai API
@pytest.mark.anyio
async def test_weekly_calorie_review_updates_existing_targets(auth_case):
    client, mail, db = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    now = datetime.now(UTC)
    today = now.astimezone(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    sunday = today - timedelta(days=today.weekday() + 1)
    await db.execute(insert(weigh_ins), [
        {"profile_id": UUID(profile), "day": sunday - timedelta(days=delta), "weight_kg": kg}
        for delta, kg in ((0, 79), (3, 79), (6, 79), (7, 78), (10, 78), (13, 78))
    ])
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as session:
        service = TrackingService(SQLTrackingStore(session), SQLHealthStore(session))
        assert await service.review_calories(UUID(profile), now)
        assert not await service.review_calories(UUID(profile), now)
    review = await client.get("/profiles/me/calorie-review", headers=headers)
    assert review.status_code == 200, review.text
    decision = review.json()["decision"]
    assert decision["action"] == "decrease" and decision["weekly_change_pct"] == 1.28
    targets = await client.get(f"/targets/{profile}", headers=headers)
    meals = await client.get("/meals/today", headers=headers)
    assert decision["new_calories"] == targets.json()["calories"] == meals.json()["calorie_target"]
    summary = await client.get(f"/profiles/{profile}/weekly-summary", headers=headers)
    assert summary.status_code == 200 and summary.json()["calorie_review"] == review.json()


# nnkienn: không có model vẫn chạy câu lệnh rõ ràng; bữa chờ xác nhận, cân có thể lưu và hoàn tác
@pytest.mark.anyio
async def test_coach_logs_without_model_and_undoes(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    url = "/coach/messages"
    urgent = await client.post(url, headers=headers, json={"message": "Tôi đau ngực khi tập"})
    assert urgent.json()["status"] == "urgent" and "115" in urgent.json()["message"]
    meal = await client.post(url, headers=headers, json={"message": "Mình ăn 150g cơm trắng"})
    assert meal.status_code == 200, meal.text
    assert meal.json()["status"] == "review" and meal.json()["meal"] is None
    assert meal.json()["suggestions"][0]["calories"] == 195
    assert (await client.get("/meals/today", headers=headers)).json()["consumed_calories"] == 0
    weight = await client.post(url, headers=headers, json={"message": "Tôi cân 77,4 kg"})
    reading = weight.json()["saved_weight"]
    assert weight.json()["status"] == "answered" and reading["weight_kg"] == 77.4
    assert [item["weight_kg"] for item in
            (await client.get("/weight-logs", headers=headers)).json()] == [77.4]
    jump = await client.post(url, headers=headers, json={"message": "Tôi cân 90 kg"})
    assert jump.json()["status"] == "review" and jump.json()["saved_weight"] is None
    assert jump.json()["weight"]["confirmed_previous"]["weight_kg"] == 77.4
    undo = await client.delete(f"/weight-logs/{reading['day']}", headers=headers)
    assert undo.status_code == 204
    assert (await client.get("/weight-logs", headers=headers)).json() == []
    summary = await client.post(url, headers=headers, json={"message": "Tóm tắt tuần"})
    assert summary.json()["summary"]["report"]["profile_id"] == profile
    combined = await client.post(url, headers=headers, json={
        "message": (
            "Mình ăn 150g cơm trắng; 80g chuối; mình ăn thêm 50g trứng luộc; "
            "mình cân 77,4 kg; mình uống 2 ly nước; tóm tắt tuần"
        ),
    })
    assert combined.status_code == 200, combined.text
    result = combined.json()
    assert [entry["tool"] for entry in result["results"]] == ["meal", "weight", "water", "week"]
    assert result["meal"] is None and len(result["suggestions"]) == 3
    assert result["saved_weight"]["weight_kg"] == 77.4
    assert result["saved_water"]["amount_ml"] == 500
    assert result["summary"]["report"]["profile_id"] == profile


# nnkienn: agent gọi nhiều công cụ qua nhiều vòng; tham số sai/không có trong tin nhắn bị chặn;
# lời model có số bịa bị thay bằng câu mẫu; tín hiệu khẩn cấp không tới model
@pytest.mark.anyio
async def test_coach_agent_tool_calls_are_validated_and_grounded(auth_case):
    client, mail, db = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, load_catalog(FIXTURE_DIRECTORY / "exercises.json"))

    def call(name, arguments, index=0):
        return ToolRequest(f"{name}-{index}", name, json.dumps(arguments, ensure_ascii=False))

    meal = {"items": [{"name": "cơm trắng", "quantity": 150, "unit": "g"}]}
    model = FakeLLM(
        ToolReply(None, (
            call("log_weight", {"weight_kg": 99}),
            call("today_workout", {"profile_id": profile}),  # Bỏ qua: danh tính lấy từ phiên.
            call("log_weight", {"weight_kg": 999}, 2),
            call("exercise_guide", {"question": "chống đẩy tường làm thế nào"}),
        )),
        ToolReply(None, (
            call("log_weight", {"weight_kg": 77.4}, 1), call("log_meal", meal),
            call("today_workout", {}, 1), call("week_summary", {}),
            call("log_water", {}),
        )),
        LLMUnavailable(),  # Lời động viên tuần rơi về câu mẫu.
        ToolReply("Chống đẩy tường: giữ thân thẳng, hạ ngực về phía tường.", ()),
        ToolReply(None, (call("exercise_guide", {"question": "chống đẩy tường"}),)),
        ToolReply("Tập 45 phút mỗi ngày để đảm bảo giảm cân.", ()),
        ToolReply("Tập 30 phút mỗi ngày.", ()),  # Viết lại vẫn bịa số → câu do code viết.
        ToolReply("Gà kho chỉ 180 kcal.", ()),
        ToolReply("Bỏ da gà và kho ít dầu là nhẹ hơn nhiều.", ()),  # Viết lại đạt.
        ToolReply("Đã ghi 1 ly nước rồi nhé!", ()),  # Nói đã ghi mà chưa gọi công cụ.
        ToolReply(None, (call("log_water", {}, 3),)),
    )
    client._transport.app.state.llm = model
    url = "/coach/messages"
    emergency = await client.post(url, headers=headers, json={
        "message": "Mình ăn 150g cơm trắng; tôi đau ngực khi tập",
    })
    assert emergency.json()["status"] == "urgent"
    assert emergency.json()["results"] == [] and model.calls == []

    message = ("Mức 77,4 kg, phần 150g cơm trắng, uống 1 ly nước, lịch của mình, tóm kết tuần, "
               "chống đẩy tường?")
    response = await client.post(url, headers=headers, json={
        "message": message, "history": [{"role": "user", "content": "Chào coach"}],
    })
    assert response.status_code == 200, response.text
    answer = response.json()
    assert len(model.calls) == 4
    assert "Chào coach" in model.calls[0].prompt and "calo_hom_nay" in model.calls[0].system
    tool_messages = [item for item in json.loads(model.calls[1].prompt) if item["role"] == "tool"]
    assert len(json.loads(model.calls[3].prompt)) == 2 + (1 + 4) + (1 + 5)  # 2 tin + 2 vòng
    assert json.loads(tool_messages[0]["content"])["status"] == "insufficient"  # 99 kg không có
    assert json.loads(tool_messages[1]["content"])["status"] == "answered"
    assert json.loads(tool_messages[2]["content"])["status"] == "error"  # 999 kg sai schema
    assert {item["tool"] for item in answer["results"]} == {
        "weight", "today", "guide", "meal", "week", "water"}
    assert answer["saved_weight"]["weight_kg"] == 77.4
    assert answer["meal"] is None and answer["suggestions"][0]["macros"]["protein_g"] == 4.04
    assert answer["saved_water"]["amount_ml"] == 250
    assert answer["sources"][0]["exercise_id"] == "wall-push-up"
    assert answer["message"].endswith("hạ ngực về phía tường.")
    assert (await client.get("/meals/today", headers=headers)).json()["total"] == 0

    invented = await client.post(url, headers=headers, json={"message": "chống đẩy tường?"})
    assert invented.json()["message"] == "Theo hướng dẫn trong kho bài tập:"
    assert invented.json()["sources"]

    retry = json.loads(model.calls[6].prompt)[-1]["content"]
    assert "đảm bảo giảm" in retry and "45" in retry
    chat = await client.post(url, headers=headers, json={"message": "Gà kho sao cho nhẹ?"})
    assert chat.json()["status"] == "answered" and chat.json()["results"] == []
    assert chat.json()["message"] == "Bỏ da gà và kho ít dầu là nhẹ hơn nhiều."
    assert len(model.calls) == 9

    water = await client.post(url, headers=headers, json={
        "message": "vừa uống 1 ly nước, tập bị đau gối"})
    assert [item["tool"] for item in water.json()["results"]] == ["pain", "water"]
    assert water.json()["saved_water"]["amount_ml"] == 250 and len(model.calls) == 11
    assert "chưa gọi công cụ" in json.loads(model.calls[10].prompt)[-1]["content"]


# nnkienn: cổng đồng ý chặn gọi dự phòng trước khi chọn và sau khi thu hồi
@pytest.mark.anyio
async def test_ai_backup_sends_only_bounded_payload_when_opted_in(auth_case):
    client, _, headers, plan_url, _ = await make_plan(auth_case)
    app = client._transport.app
    app.state.settings = app.state.settings.model_copy(update={
        "llm_backup_base_url": "https://backup.example.org/v1",
        "llm_backup_provider": "Nhà cung cấp thử nghiệm",
    })
    # nnkienn: trả mã bài và lý do thuộc chính tập ứng viên gửi sang dự phòng
    def choose(call):
        return json.dumps({"choices": [{
            "slot": slot["slot"], "exercise_id": slot["candidates"][0]["exercise_id"],
            "reason": slot["candidates"][0]["reasons"][0],
        } for slot in json.loads(call.prompt)["slots"]]})

    app.state.llm = FakeLLM(*(LLMUnavailable() for _ in range(3)))
    backup = FakeLLM(choose)
    app.state.llm_backup = backup
    settings_url = "/profiles/me/ai-preferences"
    before = (await client.get(settings_url, headers=headers)).json()
    assert before["allowed"] is None
    health_url = "/profiles/" + plan_url.split("/")[-1] + "/health"
    for allowed, revision in ((None, "một"), (True, "hai"), (False, "ba")):
        if allowed is not None:
            updated = await client.put(settings_url, headers=headers,
                                       json={"notice": before["notice"], "allowed": allowed})
            assert updated.json()["allowed"] is allowed
        health_record = await client.put(health_url, headers=headers, json={
            **PROFILE, "goal_note": f"Ghi chú {revision} fit-private@example.org",
        })
        assert health_record.status_code == 204
        plan = await client.post(plan_url, headers=headers)
        assert plan.status_code == 200, plan.text
        assert len(backup.calls) == (0 if allowed is None else 1)
    prompt = backup.calls[0].prompt
    assert "fit-private" not in prompt and "goal_note" not in prompt


# nnkienn: đăng ký được cách ly theo hồ sơ và transport thực dùng VAPID + mã hóa
@pytest.mark.anyio
async def test_web_push_registration_ownership_and_encryption(auth_case):
    client, mail, _ = auth_case
    _, headers = await sign_in(client, mail)
    _, other = await sign_in(client, mail)
    signing = ec.generate_private_key(ec.SECP256R1())
    client._transport.app.state.vapid_key = signing
    endpoint = "https://fcm.googleapis.com/fcm/send/fixture-token"
    keys = {"p256dh": public_push_key(ec.generate_private_key(ec.SECP256R1())),
            "auth": encode_push_key(bytes(range(16)))}
    url = "/push-subscriptions"
    assert (await client.get(url, headers=headers)).json()["public_key"] == public_push_key(signing)
    rejected = await client.put(url, headers=headers,
                                json={"endpoint": "https://localhost/private", "keys": keys})
    assert rejected.status_code == 422
    sub = {"endpoint": endpoint, "keys": keys}
    saved = await client.put(url, headers=headers, json=sub)
    assert saved.status_code == 200, saved.text
    assert (await client.put(url, headers=headers, json=sub)).json() == saved.json()
    assert (await client.put(url, headers=other, json=sub)).status_code == 409
    item_url = f"{url}/{saved.json()['id']}"
    assert (await client.delete(item_url, headers=other)).status_code == 204
    assert len((await client.get(url, headers=headers)).json()["subscriptions"]) == 1

    # nnkienn: khẳng định payload đã mã hóa và chữ ký gửi đúng URL mà không gọi nhà cung cấp
    def intercept(request):
        assert str(request.url) == endpoint
        assert request.headers["Authorization"].startswith("vapid t=")
        assert request.headers["Content-Encoding"] == "aes128gcm"
        assert request.content and b"Nyxara Fit" not in request.content
        return httpx.Response(201)

    async with httpx.AsyncClient(transport=httpx.MockTransport(intercept)) as push:
        assert await send_reminder(push, endpoint, **keys, key=signing,
                                   subject="mailto:fit@example.org") == 201
    assert (await client.delete(item_url, headers=headers)).status_code == 204
    assert not (await client.get(url, headers=headers)).json()["subscriptions"]


# nnkienn: beat chỉ đẩy khi đến giờ và lặp task không gửi lại cùng ngày
@pytest.mark.anyio
@pytest.mark.parametrize("delivery_status", [201, 404, 410, None], ids=[
    "sent-once", "gone-404", "gone-410", "already-started",
])
async def test_reminder_job_checks_live_schedule_and_deduplicates(
    auth_case, monkeypatch, delivery_status,
):
    # nnkienn: giữ giờ hồ sơ ở đúng thứ Hai để có buổi tập cần nhắc
    class ReminderClock(datetime):
        # nnkienn: trùng thời điểm chạy worker và lúc tạo lịch
        @classmethod
        def now(cls, tz=None):
            return MONDAY.astimezone(tz)

    for module in (health_profile, today_workout, training_plan):
        monkeypatch.setattr(module, "datetime", ReminderClock)
    client, _, headers, plan_url, _ = await make_plan(auth_case)
    _, _, db = auth_case
    profile = plan_url.rsplit("/", 1)[-1]
    local = MONDAY.astimezone(ZoneInfo("Asia/Ho_Chi_Minh"))
    response = await client.put(f"/profiles/{profile}/health", headers=headers, json={
        **PROFILE, "setting": "home", "equipment": ["wall", "chair", "mat"],
        "preferred_time": local.strftime("%H:%M"),
    })
    assert response.status_code == 204, response.text
    assert (await client.post(plan_url, headers=headers)).status_code == 200
    key = ec.generate_private_key(ec.SECP256R1())
    app = client._transport.app
    app.state.vapid_key = key
    registered = await client.put("/push-subscriptions", headers=headers, json={
        "endpoint": "https://web.push.apple.com/fit-test-subscription",
        "keys": {"p256dh": public_push_key(key), "auth": encode_push_key(bytes(16))},
    })
    assert registered.status_code == 200, registered.text
    secret = int(key.private_numbers().private_value).to_bytes(32, "big")
    monkeypatch.setattr(worker, "settings", app.state.settings.model_copy(update={
        "push_vapid_private_key": SecretStr(encode_push_key(secret)),
        "push_vapid_subject": "mailto:fit@example.org",
    }))

    # nnkienn: giữ dữ liệu test trong giao dịch rollback thay vì kết nối database bên ngoài
    class TestEngine:
        # nnkienn: fixture kiểm thử chịu trách nhiệm đóng kết nối thật
        async def dispose(self):
            return None

    monkeypatch.setattr(worker, "create_database_engine", lambda _: TestEngine())
    monkeypatch.setattr(worker, "async_sessionmaker", lambda _, **kw: async_sessionmaker(
        db, join_transaction_mode="create_savepoint", **kw,
    ))
    sent_endpoints = []

    # nnkienn: thay riêng việc gửi qua mạng để đếm lệnh worker phát ra
    async def send(_, endpoint, *_args):
        assert db.get_nested_transaction() is None
        assert delivery_status is not None
        sent_endpoints.append(endpoint)
        return delivery_status

    monkeypatch.setattr(worker, "send_reminder", send)
    if delivery_status is None:
        ready = (await client.get(WORKOUT, headers=headers)).json()
        started = await step(client, headers, ready, "start")
        assert started.status_code == 200, started.text
    assert await worker.run_workout_reminders(MONDAY - timedelta(minutes=1)) == 0
    assert await worker.run_workout_reminders(MONDAY) == (1 if delivery_status == 201 else 0)
    assert await worker.run_workout_reminders(MONDAY + timedelta(minutes=1)) == 0
    subscription_settings = await client.get("/push-subscriptions", headers=headers)
    assert bool(subscription_settings.json()["subscriptions"]) == (delivery_status in (201, None))
    assert sent_endpoints == (
        [] if delivery_status is None else ["https://web.push.apple.com/fit-test-subscription"]
    )


# nnkienn: từ đồng nghĩa không khớp chữ nhận gợi ý qua vector cục bộ
@pytest.mark.anyio
async def test_food_search_preserves_exact_before_semantic():
    # nnkienn: hai món trực giao để phát hiện lỗi xếp hạng vector
    class FakeEmbedding:
        # nnkienn: giả lập BGE-M3 nhận tên chuẩn và từ đồng nghĩa
        async def embed(self, texts):
            return [[1, 0] if text in ("Gạo tẻ đã nấu", "gạo đã nấu") else [0, 1]
                    for text in texts]

    labels = {"rice": ("Cơm trắng", "Gạo tẻ đã nấu"), "apple": ("Táo",)}
    search = FoodSearch(labels, FakeEmbedding())
    assert await search.search("gạo đã nấu", 1) == ["rice"]
    assert await search.search("Táo", 1) == ["apple"]


# nnkienn: lời model lộ tên công cụ nội bộ hoặc có số không nguồn thì bị loại
def test_coach_reply_guard():
    assert reply_problems("Bỏ da gà, kho ít dầu và ăn kèm 2 đĩa rau.", "") == []
    assert reply_problems("Bạn dùng exercise_guide để hỏi nhé.", "") == [
        "có từ không được dùng «exercise_guide»"]
    assert reply_problems("Gà kho chỉ 180 kcal.", "") == ["có số không có trong dữ liệu: 180"]
    assert reply_problems("Đi bộ thêm 10 phút, giảm 5% calo.", "") == [
        "có số không có trong dữ liệu: 10, 5"]
    assert reply_problems("Tập 3 buổi/tuần là đủ.", "") == ["có số không có trong dữ liệu: 3"]
    assert reply_problems("Làm bước 1 rồi 2 hiệp nữa.", "") == []
    assert reply_problems("Còn 1880 kcal.", '{"con_lai": 1880}') == []
