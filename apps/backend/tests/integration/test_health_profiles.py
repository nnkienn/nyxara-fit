import json
from dataclasses import asdict, replace
from datetime import date, datetime
from functools import partial
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from test_meals import MANUAL, prepare_health
from test_meals import sign_in as verified_sign_in

from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.application.training.training_plan import TrainingPlanService
from app.config import FIXTURE_DIRECTORY, Settings
from app.domain.health.profile import ScreeningAnswers
from app.domain.health.safety import evaluate_screening
from app.domain.ports.llm import LLMUnavailable
from app.domain.training.planning import build_slots
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.health.models import (
    health_consents,
    health_profiles,
    plans,
    screenings,
)
from app.infrastructure.adapters.llm.fake import FakeLLM
from app.presentation.api import dependencies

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


# nnkienn: chọn bài cuối hoặc làm sai có chủ ý một trường để kiểm đường thử lại
def choose_plan(call, **invalid_choice):
    choices = [
        {"slot": slot["slot"], "exercise_id": slot["candidates"][-1]["exercise_id"],
         "reason": "setting"}
        for slot in json.loads(call.prompt)["slots"]
    ]
    choices[0].update(invalid_choice)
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
        ("POST", "/workouts/today/actions", {
            "action": "start", "plan_id": str(uuid4()), "day": date.today().isoformat(),
            "revision": 0,
        }),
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
    assert (await client.get(f"{base}/health", headers=headers)).json()["stage"] == "consent"
    assert (
        await client.put(f"{base}/health-consent", headers=headers, json=consent)
    ).status_code == 204
    assert (await client.get(f"{base}/health", headers=headers)).json()["stage"] == "profile"
    assert (await client.put(f"{base}/health", headers=headers, json=PROFILE)).status_code == 204
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert (status["stage"], status["plan_status"]) == ("ready", "needs_screening")
    blocked = await client.post(f"/plans/{profile_id}", headers=headers)
    assert blocked.status_code == 409 and "sàng lọc" in blocked.json()["detail"]
    assert (await client.get("/meals/today", headers=headers)).status_code == 200


# nnkienn: dừng lộ trình vẫn ghi nhật ký được và có thể sàng lọc lại
@pytest.mark.anyio
async def test_screening_stop_allows_tracking_and_retest(auth_case):
    client, mail, _ = auth_case
    profile_id, headers = await verified_sign_in(client, mail)
    await prepare_health(client, profile_id, headers)
    base = f"/profiles/{profile_id}"
    stopped = await client.post(
        f"{base}/screening", headers=headers, json=asdict(replace(ANSWERS, chest_pain=True))
    )
    assert "115" in stopped.json()["advice"]
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert (status["stage"], status["plan_status"]) == ("ready", "stopped")
    blocked = await client.post(f"/plans/{profile_id}", headers=headers)
    assert blocked.status_code == 409 and blocked.json()["detail"] == stopped.json()["advice"]
    assert (await client.post(
        "/workouts/today/clear-stop", headers=headers, json={"confirmed_no_symptoms": True},
    )).status_code == 409
    draft = await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})
    assert draft.status_code == 201
    confirmed = await client.put(f"/meals/{draft.json()['id']}/confirmation", headers=headers)
    assert confirmed.status_code == 200
    today = (await client.get("/meals/today", headers=headers)).json()
    assert today["consumed_calories"] == confirmed.json()["calories"] > 0

    water = await client.put(
        f"/water-logs/{uuid4()}", headers=headers, json={"day": today["day"], "amount_ml": 250},
    )
    assert water.status_code == 201
    weight = await client.put(
        f"/weight-logs/{today['day']}", headers=headers, json={"weight_kg": 78},
    )
    assert weight.status_code == 201
    assert (await client.get(f"{base}/reports?period=week", headers=headers)).status_code == 200

    repeated = await client.post(
        f"{base}/screening", headers=headers, json=asdict(replace(ANSWERS, takes_medication=True))
    )
    assert repeated.json()["result"] == "caution"
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert (status["stage"], status["plan_status"]) == ("ready", "ready")


# nnkienn: tạo lộ trình từ hàm thật và kho bài thật, kiểm tra mục tiêu và sàng lọc
@pytest.mark.anyio
@pytest.mark.parametrize("model_mode", ["default", "retry", "invalid", "offline", "park"])
async def test_nam_can_create_and_read_plan(auth_case, monkeypatch, model_mode):
    client, mail, db = auth_case
    outside_catalog = partial(choose_plan, exercise_id="outside-catalog")
    scripts = {
        "retry": (outside_catalog, choose_plan),
        "invalid": (outside_catalog, partial(choose_plan, reason="outside-allowed-reasons")),
        "offline": (LLMUnavailable(),),
        "park": (choose_plan,),
    }
    model = FakeLLM(*scripts[model_mode]) if model_mode in scripts else None
    if model is not None:
        monkeypatch.setattr(
            dependencies, "TrainingPlanService",
            lambda store, _, backup: TrainingPlanService(store, model, backup),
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
    if model_mode == "park":
        assert (await client.put(f"{base}/health", headers=headers, json={
            **profile, "setting": "other",
        })).status_code == 422
        assert (await client.put(f"{base}/health", headers=headers, json={
            **profile, "setting": "park", "setting_note": "Đau ngực khi tập",
        })).status_code == 422
        profile.update(
            setting="park", setting_note="  Công viên có tường chắc  ", goal_note="Leo cầu thang",
        )
    assert (await client.put(f"{base}/health", headers=headers, json=profile)).status_code == 204
    status = (await client.get(f"{base}/health", headers=headers)).json()
    assert status["recommended_ui_mode"] == "simple"
    if model_mode == "park":
        assert status["health"]["setting"] == "park"
        assert status["health"]["setting_note"] == "Công viên có tường chắc"
        assert status["health"]["goal_note"] == "Leo cầu thang"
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
        assert len(model.calls) == (1 if model_mode in ("offline", "park") else 2)
        if model_mode in ("retry", "park"):
            selected_ids = {slot: item["exercise_id"] for slot, item in selected_by_slot.items()}
            payload = json.loads(model.calls[-1].prompt)
            assert selected_ids == {
                slot["slot"]: slot["candidates"][-1]["exercise_id"] for slot in payload["slots"]
            }
            explanation = GYM_EXPLANATION
            if model_mode == "park":
                explanation = "Bài này có thể tập ngoài trời với dụng cụ bạn đã chọn."
                assert payload["preferences"] == {
                    "goal": profile["goal"], "goal_note": "Leo cầu thang",
                    "setting": "park", "setting_note": "Công viên có tường chắc",
                }
            assert all(item["explanation"] == explanation for item in selected_by_slot.values())
        else:
            assert all(
                item["explanation"] == DEFAULT_EXPLANATION for item in selected_by_slot.values()
            )
    assert len({session["day"] for session in plan["sessions"]}) == min(3, 7 - today.weekday())
    assert any(item["exercise_id"] for session in plan["sessions"] for item in session["items"])
    for session in plan["sessions"]:
        selected = [item for item in session["items"] if item["exercise_id"]]
        assert len({item["exercise_id"] for item in selected}) == len(selected)
        for item in selected:
            exercise = catalog[item["exercise_id"]]
            assert exercise.pattern == item["pattern"]
            assert ("home" if model_mode == "park" else "gym") in exercise.settings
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
        assert len(model.calls) == (1 if model_mode in ("offline", "park") else 2)


# nnkienn: xem đúng bài trước khi tập, lưu hiệp, khôi phục nghỉ và giữ chặn an toàn
@pytest.mark.anyio
@pytest.mark.parametrize("case", ["finish", "urgent"])
async def test_today_workout_progress_and_safety(auth_case, case):
    client, mail, db = auth_case
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    inventory = {entry.exercise.id: entry.exercise for entry in entries}
    async with AsyncSession(db, join_transaction_mode="create_savepoint") as seed, seed.begin():
        await seed_catalog(seed, entries)
    registration, profile_id, headers = await sign_in(client)
    verified = await client.post("/auth/verify-email", headers=MOBILE, json={
        "registration_id": registration, "code": mail.code()
    })
    assert verified.status_code == 204
    base = f"/profiles/{profile_id}"
    status = (await client.get(f"{base}/health", headers=headers)).json()
    consent = {"version": status["consent_version"]}
    profile = {**PROFILE, "sessions_per_week": 7, "equipment": ["wall", "chair", "mat"]}
    accepted = await client.put(f"{base}/health-consent", headers=headers, json=consent)
    assert accepted.status_code == 204
    assert (await client.put(f"{base}/health", headers=headers, json=profile)).status_code == 204
    assert (await client.post(
        f"{base}/screening", headers=headers, json=asdict(ANSWERS)
    )).status_code == 200
    plan_endpoint = f"/plans/{profile_id}"
    assert (await client.post(plan_endpoint, headers=headers)).status_code == 200

    endpoint = "/workouts/today"
    assert (await client.get(endpoint)).status_code == 401
    state = (await client.get(endpoint, headers=headers)).json()
    assert state["status"] == "ready"
    assert state["preview"] is None
    preview_state = (await client.get(endpoint, params={"preview": "true"}, headers=headers)).json()
    preview = preview_state["preview"]
    assert preview["setting"] == profile["setting"]
    assert preview["session_number"] == 1
    assert preview["session_count"] == 7 - date.fromisoformat(state["day"]).weekday()
    assert len(preview["exercises"]) == state["exercise_count"]
    assert all(item["image_url"] for item in preview["exercises"])
    assert preview_state["revision"] == state["revision"]

    # nnkienn: gửi đúng khóa và revision từ phản hồi trước
    async def step(view, action, **extra):
        payload = {
            "plan_id": view["plan_id"], "day": view["day"], "revision": view["revision"],
            "action": action, **extra,
        }
        return await client.post(endpoint + "/actions", headers=headers, json=payload)

    started = await step(state, "start")
    assert started.status_code == 200, started.text
    active = started.json()
    assert active["status"] == "exercise" and active["revision"] == 1
    assert active["exercise"]["exercise_id"] == preview["exercises"][0]["exercise_id"]
    previewed = await client.get(endpoint, params={"preview": "true"}, headers=headers)
    # nnkienn: bỏ qua server_now thay đổi theo mili-giây khi so khớp trạng thái buổi tập
    def without_clock(body):
        return {k: v for k, v in body.items() if k != "server_now"}
    assert without_clock(previewed.json()) == without_clock(active)
    assert (await step(active, "record_set", day="1900-01-01")).status_code == 409
    recorded = await step(active, "record_set")
    assert recorded.status_code == 200, recorded.text
    rest = recorded.json()
    assert rest["status"] == "rest" and rest["rest_started_at"]
    assert rest["completed_sets"] == 1 and rest["exercise"]["sets_completed"] == 1
    assert (await step(active, "record_set")).status_code == 409
    assert without_clock((await client.get(endpoint, headers=headers)).json()) == without_clock(
        rest,
    )

    if case == "urgent":
        stopped = await step(active, "report_pain", pain="urgent")
        assert stopped.status_code == 200 and stopped.json()["stopped"] == "urgent"
        assert (await step(rest, "resume")).json()["status"] == "stopped"
        assert (await client.put(
            f"{base}/health", headers=headers, json={**profile, "preferred_time": "08:00:00"},
        )).status_code == 204
        assert (await client.post(plan_endpoint, headers=headers)).status_code == 200
        assert (await client.get(endpoint, headers=headers)).json()["stopped"] == "urgent"
        assert (await client.post(
            "/workouts/today/clear-stop", headers=headers, json={"confirmed_no_symptoms": False},
        )).status_code == 422
        restored = await client.post(
            "/workouts/today/clear-stop", headers=headers, json={"confirmed_no_symptoms": True},
        )
        assert restored.status_code == 200 and restored.json()["status"] == "exercise"
        assert restored.json()["stopped"] is None and restored.json()["completed_sets"] == 1
        assert (await client.post(
            "/workouts/today/clear-stop", headers=headers, json={"confirmed_no_symptoms": True},
        )).status_code == 409
        return

    original = rest["exercise"]["exercise_id"]
    changed = await step(rest, "report_pain", pain="knee")
    assert changed.status_code == 200, changed.text
    view = changed.json()
    assert view["completed_sets"] == 1
    assert view["swapped"] or view["skipped"]
    while view["status"] == "exercise":
        item = view["exercise"]
        assert item["exercise_id"] != original
        assert inventory[item["exercise_id"]].joint_load["knee"] == 0
        response = await step(view, "next")
        assert response.status_code == 200
        view = response.json()
    assert view["status"] == "effort"
    back_to_first = await step(view, "select_exercise", position=0)
    assert back_to_first.status_code == 200 and back_to_first.json()["status"] == "exercise"
    assert back_to_first.json()["exercise_number"] == 1
    assert len(back_to_first.json()["session_exercises"]) == back_to_first.json()["exercise_count"]
    view = back_to_first.json()
    while view["status"] == "exercise":
        response = await step(view, "next")
        assert response.status_code == 200
        view = response.json()
    assert view["status"] == "effort"
    assert (await step(view, "finish")).status_code == 409
    finished = await step(view, "finish", effort=2)
    assert finished.status_code == 200, finished.text
    assert finished.json()["status"] == "complete" and finished.json()["effort"] == 2
    assert without_clock((await client.get(endpoint, headers=headers)).json()) == without_clock(
        finished.json(),
    )
    reopened = await client.post("/workouts/today/reopen", headers=headers)
    assert reopened.status_code == 200 and reopened.json()["status"] == "exercise"
    assert reopened.json()["completed_sets"] == 1
    finished_again = await step(reopened.json(), "end_early", effort=2)
    assert finished_again.status_code == 200 and finished_again.json()["status"] == "complete"

    assert (await client.put(
        f"{base}/health", headers=headers, json={**profile, "preferred_time": "09:00:00"},
    )).status_code == 204
    replacement_plan = await client.post(plan_endpoint, headers=headers)
    assert replacement_plan.status_code == 200
    assert all(
        item["exercise_id"] != original
        for session in replacement_plan.json()["sessions"] for item in session["items"]
    )


# nnkienn: kiểm tra cấu hình bên kiểm soát bắt buộc ngoài localhost
def test_data_controller_required_in_production():
    base = {
        "database_url": "postgresql+psycopg://fit@localhost/fit",
        "redis_url": "redis://localhost/0",
        "auth_signing_key": "x" * 32,
    }
    local = Settings(**base)
    assert (local.fit_controller_name, local.fit_contact_email) == ("", "")

    prod = {
        **base,
        "auth_public_web_url": "https://fit.example.org",
        "auth_email_backend": "smtp",
        "smtp_host": "smtp.example.org",
        "smtp_username": "fit",
        "smtp_password": "secret",
        "smtp_from": "fit@example.org",
    }
    with pytest.raises(ValidationError, match="FIT_CONTROLLER_NAME"):
        Settings(**prod)
    with pytest.raises(ValidationError, match="FIT_CONTACT_EMAIL"):
        Settings(**prod, fit_controller_name="Nguyễn Văn Nam", fit_contact_email="khong-hop-le")

    ok = Settings(
        **prod,
        fit_controller_name="  Nguyễn Văn Nam  ",
        fit_contact_email="  privacy@example.org  ",
    )
    assert ok.fit_controller_name == "Nguyễn Văn Nam"
    assert ok.fit_contact_email == "privacy@example.org"


# nnkienn: xác nhận trạng thái hồ sơ sức khỏe trả phiên bản đồng ý mới và thông tin bên kiểm soát
@pytest.mark.anyio
async def test_health_status_exposes_data_controller(auth_case):
    client, mail, _ = auth_case
    profile_id, headers = await verified_sign_in(client, mail)
    state = client._transport.app.state
    state.settings = state.settings.model_copy(update={
        "fit_controller_name": "Nguyễn Văn Nam",
        "fit_contact_email": "privacy@example.org",
    })
    response = await client.get(f"/profiles/{profile_id}/health", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["consent_version"] == HEALTH_CONSENT_VERSION == "2026-12-19"
    assert body["data_controller"] == {
        "name": "Nguyễn Văn Nam",
        "contact_email": "privacy@example.org",
    }
