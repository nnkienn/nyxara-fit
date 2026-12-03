import json
from dataclasses import asdict, replace
from datetime import date, datetime
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.authorization import authorize
from app.application.health import HealthService
from app.config import FIXTURE_DIRECTORY
from app.domain.auth import Actor
from app.domain.errors import EmailVerificationRequired
from app.domain.health import ScreeningAnswers
from app.domain.planning import build_slots
from app.domain.ports.llm import LLMUnavailable
from app.domain.safety import evaluate_screening
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.health.models import (
    health_consents,
    health_profiles,
    plans,
    screenings,
)
from app.presentation.api.routes import health_profiles as health_routes

PROFILE = {
    "sex": "male",
    "birth_date": "1998-01-10",
    "height_cm": 170,
    "weight_kg": 78,
    "activity_level": "light",
    "goal": "lose_fat",
    "setting": "gym",
    "equipment": ["wall"],
    "painful_joints": ["knee"],
    "level": 1,
    "sessions_per_week": 3,
    "preferred_time": "07:00:00",
    "tech_comfort": "comfortable",
}
ANSWERS = ScreeningAnswers(False, False, False, False, False, False, False, False, False)
MOBILE = {"X-Client": "mobile"}
PASSWORD = "Buoi-tap-gia-cua-Nam-2030"
DEFAULT_EXPLANATION = "Bài phù hợp với nơi tập, dụng cụ và mức tập bạn đã chọn."
GYM_EXPLANATION = "Bài này phù hợp với buổi tập ở phòng gym."


# nnkienn: model giả thử chọn bài cuối và ép thử lại nếu kết quả lần đầu sai
class PlanModel:
    def __init__(self, mode: str) -> None:
        self.mode = mode
        self.calls = 0
        self.selected: dict[int, str] = {}

    # nnkienn: mô phỏng kết quả hợp lệ, ID sai, lý do sai và lỗi kết nối
    async def complete_json(self, system: str, prompt: str) -> str:
        self.calls += 1
        if self.mode == "offline":
            raise LLMUnavailable
        choices = []
        for slot in json.loads(prompt)["slots"]:
            candidate = slot["candidates"][-1]
            self.selected[slot["slot"]] = candidate["exercise_id"]
            choices.append({
                "slot": slot["slot"], "exercise_id": candidate["exercise_id"], "reason": "setting"
            })
        if self.calls == 1:
            choices[0]["exercise_id"] = "outside-catalog"
        elif self.mode == "invalid":
            choices[0]["reason"] = "outside-allowed-reasons"
        return json.dumps({"choices": choices})


# nnkienn: một hồ sơ giả có phiên đăng nhập để thử luồng HTTP thật
async def sign_in(client):
    credentials = {"email": f"nam-{uuid4().hex}@example.org", "password": PASSWORD}
    registration = await client.post("/auth/register", headers=MOBILE, json=credentials)
    assert registration.status_code == 202
    login = await client.post("/auth/login", headers=MOBILE, json=credentials)
    assert login.status_code == 200
    session = login.json()
    return (
        registration.json()["registration_id"],
        session["profile_id"],
        {"Authorization": f"Bearer {session['access_token']}"},
    )


# nnkienn: từng câu sàng lọc có kết quả xác định, dấu hiệu dừng luôn được ưu tiên
@pytest.mark.parametrize(
    ("answer", "result"),
    [
        ("chest_pain", "stop"),
        ("unusual_breathlessness", "stop"),
        ("dizziness_or_fainting", "stop"),
        ("heart_disease", "stop"),
        ("uncontrolled_condition", "stop"),
        ("pregnant", "stop"),
        ("recent_injury", "stop"),
        ("controlled_hypertension", "caution"),
        ("takes_medication", "caution"),
    ],
)
def test_screening_question(answer, result):
    assert evaluate_screening(ANSWERS)[0] == "ok"
    assert evaluate_screening(replace(ANSWERS, **{answer: True}))[0] == result
    assert evaluate_screening(replace(ANSWERS, chest_pain=True, takes_medication=True))[0] == "stop"


# nnkienn: khung nhẹ gồm thăng bằng, vận động nhẹ và tim mạch nhẹ
def test_build_slots_for_caution():
    slots = build_slots(3, 3, "caution")
    assert len(slots) == 3
    assert {slot.pattern for day in slots for slot in day} == {"balance", "mobility", "cardio"}
    assert build_slots(3, 1, "ok") != build_slots(3, 2, "ok")


# nnkienn: cân và bữa ăn dùng cùng cổng quyền, hồ sơ không email có thể ghi
@pytest.mark.parametrize(
    "action", ["write_health_profile", "write_screening", "write_weight", "write_meal"]
)
def test_email_health_write_policy(action):
    profile_id = uuid4()
    actor = Actor(uuid4(), uuid4(), profile_id, False, frozenset(), True)
    with pytest.raises(EmailVerificationRequired, match="xác minh email"):
        authorize(actor, action, profile_id)
    authorize(replace(actor, email_verified=True), action, profile_id)
    authorize(replace(actor, has_email=False), action, profile_id)


# nnkienn: API trả 403 cho tài khoản chưa xác minh và không lưu gì
@pytest.mark.anyio
async def test_unverified_account_cannot_write_health(auth_case):
    client, mail, db = auth_case
    registration, profile_id, headers = await sign_in(client)
    base = f"/profiles/{profile_id}"
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert status["stage"] == "verify_email"
    consent = {"version": status["consent_version"]}
    for method, path, data in [
        ("PUT", f"{base}/health", PROFILE),
        ("PUT", f"{base}/health-consent", consent),
        ("POST", f"{base}/screening", asdict(ANSWERS)),
        ("POST", f"/plans/{profile_id}", None),
    ]:
        response = await client.request(method, path, headers=headers, json=data)
        assert response.status_code == 403
        assert response.json()["code"] == "email_verification_required"
        assert "xác minh email" in response.json()["detail"]
    for table in (health_profiles, health_consents, screenings, plans):
        count = await db.scalar(
            select(func.count())
            .select_from(table)
            .where(
                table.c.profile_id == UUID(profile_id),
            )
        )
        assert count == 0
    verified = await client.post(
        "/auth/verify-email",
        headers=MOBILE,
        json={
            "registration_id": registration,
            "code": mail.code(),
        },
    )
    assert verified.status_code == 204
    assert (
        await client.put(f"{base}/health-consent", headers=headers, json=consent)
    ).status_code == 204
    assert (await client.put(f"{base}/health", headers=headers, json=PROFILE)).status_code == 204
    assert (
        await client.post(f"{base}/screening", headers=headers, json=asdict(ANSWERS))
    ).status_code == 200


# nnkienn: tạo lộ trình từ hàm thật và kho bài thật, kiểm tra mục tiêu và sàng lọc
@pytest.mark.anyio
@pytest.mark.parametrize("model_mode", ["default", "retry", "invalid", "offline"])
async def test_nam_can_create_and_read_plan(auth_case, monkeypatch, model_mode):
    client, mail, db = auth_case
    model = None if model_mode == "default" else PlanModel(model_mode)
    if model is not None:
        monkeypatch.setattr(
            health_routes, "HealthService", lambda store, _: HealthService(store, model)
        )
    registration, profile_id, headers = await sign_in(client)
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    catalog = {entry.exercise.id: entry.exercise for entry in entries}
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, entries)
    assert (
        await client.post(
            "/auth/verify-email",
            headers=MOBILE,
            json={
                "registration_id": registration,
                "code": mail.code(),
            },
        )
    ).status_code == 204
    base = f"/profiles/{profile_id}"
    assert (await client.get("/profiles/me", headers=headers)).json()["id"] == profile_id
    assert (await client.put(f"{base}/health", headers=headers, json=PROFILE)).status_code == 409
    status = (await client.get(f"{base}/health", headers=headers)).json()
    await client.put(
        f"{base}/health-consent", headers=headers, json={"version": status["consent_version"]}
    )
    assert (
        await client.put(
            f"{base}/health",
            headers=headers,
            json={
                **PROFILE,
                "birth_date": "2020-01-10",
            },
        )
    ).status_code == 422
    today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    profile = {
        **PROFILE,
        "birth_date": date(today.year - 28, 1, 1).isoformat(),
        "tech_comfort": "limited",
    }
    assert (await client.put(f"{base}/health", headers=headers, json=profile)).status_code == 204
    assert (await client.get(f"{base}/health", headers=headers)).json()["recommended_ui_mode"] == (
        "simple"
    )
    assert (await client.post(f"/plans/{profile_id}", headers=headers)).status_code == 409
    assert (
        await client.post(f"{base}/screening", headers=headers, json=asdict(ANSWERS))
    ).status_code == 200

    target_endpoint = f"/targets/{profile_id}"
    targets = await client.get(target_endpoint, headers=headers)
    assert targets.status_code == 200
    assert targets.json() == {
        "bmi": 27.0, "bmr": 1708, "tdee": 2348, "calories": 1880,
        "protein_g": 140, "fat_g": 52, "carb_g": 213, "floor_applied": False,
    }
    endpoint = f"/plans/{profile_id}"
    generated = await client.post(endpoint, headers=headers)
    assert generated.status_code == 200, generated.text
    plan = generated.json()
    selected_by_slot = {
        index: item for index, item in enumerate(
            item for session in plan["sessions"] for item in session["items"]
        )
        if item["exercise_id"]
    }
    if model is not None:
        assert model.calls == (1 if model_mode == "offline" else 2)
        if model_mode == "retry":
            selected_ids = {slot: item["exercise_id"] for slot, item in selected_by_slot.items()}
            assert selected_ids == model.selected
            assert all(item["explanation"] == GYM_EXPLANATION for item in selected_by_slot.values())
        else:
            assert all(
                item["explanation"] == DEFAULT_EXPLANATION for item in selected_by_slot.values()
            )
    assert len({session["day"] for session in plan["sessions"]}) == 3
    assert any(item["exercise_id"] for session in plan["sessions"] for item in session["items"])
    for session in plan["sessions"]:
        selected = [item for item in session["items"] if item["exercise_id"]]
        assert len({item["exercise_id"] for item in selected}) == len(selected)
        for item in selected:
            exercise = catalog[item["exercise_id"]]
            assert exercise.pattern == item["pattern"]
            assert "gym" in exercise.settings
            assert exercise.equipment <= {"wall"}
            assert exercise.level == 1
            assert exercise.joint_load["knee"] <= 1
    today_session = next(
        (session for session in plan["sessions"] if session["day"] == today.isoformat()), None
    )
    assert plan["today_session"] == (
        {**today_session, "items": [item for item in today_session["items"] if item["exercise_id"]]}
        if today_session else None
    )
    assert (await client.get(endpoint, headers=headers)).json() == plan
    assert (await client.post(endpoint, headers=headers)).json()["id"] == plan["id"]
    guide = (await client.get("/exercises/wall-push-up", headers=headers)).json()
    assert guide["steps"] and guide["video_url"] is None
    assert (await client.get(guide["image_url"])).headers["Content-Type"] == "image/webp"
    await client.post(
        f"{base}/screening", headers=headers, json=asdict(replace(ANSWERS, chest_pain=True))
    )
    assert (await client.get(endpoint, headers=headers)).json() is None
    assert (await client.post(endpoint, headers=headers)).status_code == 409

    assert (
        await client.put(f"{base}/health", headers=headers, json={**profile, "weight_kg": 48})
    ).status_code == 204
    assert (await client.get(target_endpoint, headers=headers)).status_code == 422
    assert (
        await client.post(f"{base}/screening", headers=headers, json=asdict(ANSWERS))
    ).status_code == 200
    assert (await client.post(endpoint, headers=headers)).status_code == 422
    assert (await client.get(endpoint, headers=headers)).json() is None
    if model is not None:
        assert model.calls == (1 if model_mode == "offline" else 2)
