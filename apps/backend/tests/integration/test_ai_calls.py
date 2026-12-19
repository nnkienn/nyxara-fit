import json
from decimal import Decimal
from uuid import UUID, uuid4

import httpx
import pytest
from test_meals import prepare_health, sign_in

from app.domain.auth.accounts import Actor
from app.infrastructure.adapters.llm.openai_compatible import OpenAICompatibleLLM
from app.presentation.api.auth_dependencies import current_actor


# nnkienn: thử lại dùng chung mã yêu cầu, tính tiền cả phản hồi sai và chỉ cho chấm câu cuối
@pytest.mark.anyio
async def test_ai_usage_and_feedback(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    app = client._transport.app
    state = app.state
    state.settings = state.settings.model_copy(update={
        "ai_prices_per_million": {"test": (Decimal(1), Decimal(3))},
        "ai_daily_budget_usd": Decimal("0.0001"),
        "ai_error_threshold_pct": 40,
    })
    answers = iter(["Gà kho chỉ 180 kcal.", "Bạn có thể kho ít dầu và thêm rau nha."])

    # nnkienn: usage giả qua adapter HTTP thật
    def respond(request):
        return httpx.Response(200, json={
            "choices": [{"message": {"content": next(answers)}}],
            "usage": {"prompt_tokens": 100, "completion_tokens": 20},
        })

    question = "Gà kho sao cho nhẹ?"
    body = {"message": question, "operation_id": str(uuid4())}
    async with httpx.AsyncClient(
        base_url="https://test.invalid", transport=httpx.MockTransport(respond),
    ) as http:
        state.llm = OpenAICompatibleLLM(http, "test")
        result = (await client.post("/coach/messages", headers=headers, json=body)).json()
        assert (await client.post("/coach/messages", headers=headers, json=body)).json() == result
    url = f"/profiles/{profile}/data"
    data = (await client.get(url, headers=headers)).json()
    assert not data["ai_questions"]
    first, last = sorted(data["ai_calls"], key=lambda row: row["is_answer"])
    assert first["request_id"] == last["request_id"]
    assert last["id"] == result["call_id"] and first["outcome"] == "error"
    assert last["prompt_version"] == "coach_retry_v2" and last["outcome"] == "ok"
    assert last["input_tokens"] == 100 and last["output_tokens"] == 20
    assert question not in json.dumps(data, ensure_ascii=False)
    endpoint = "/coach/messages/{}/feedback"
    vote = {"feedback": "down"}
    denied = await client.post(endpoint.format(first["id"]), headers=headers, json=vote)
    assert denied.status_code == 404
    feedback = endpoint.format(last["id"])
    for invalid in [{**vote, "question": question}, {**vote, "share_question": True},
                    {"feedback": "up", "share_question": True, "question": question}]:
        assert (await client.post(feedback, headers=headers, json=invalid)).status_code == 422
    assert (await client.post(feedback, headers=headers, json=vote)).status_code == 204
    assert not (await client.get(url, headers=headers)).json()["ai_questions"]
    shared = {**vote, "question": question, "share_question": True}
    assert (await client.post(feedback, headers=headers, json=shared)).status_code == 204
    assert (await client.get("/admin/ai-usage", headers=headers)).status_code == 403

    # nnkienn: quản trị sau hai bước chỉ đọc số liệu gộp
    async def admin():
        return Actor(uuid4(), uuid4(), UUID(profile), True, frozenset(), True, "admin", True)

    app.dependency_overrides[current_actor] = admin
    try:
        usage = await client.get("/admin/ai-usage", headers=headers)
        assert usage.status_code == 200 and usage.headers["cache-control"] == "no-store"
        daily, coach = usage.json()
        assert daily["cost_alert"] and daily["error_alert"]
        assert daily["total"] == 2 and daily["cost_usd"] == 0.00032
        assert coach["flow"] == "coach" and coach["model"] == "test"
        assert coach["down_pct"] == 100 and coach["outcome_pct"]["error"] == 50
        assert coach["p95_ms"] >= coach["p50_ms"] >= 0
        assert question not in usage.text and profile not in usage.text
        metrics = await client.get("/admin/ai-metrics", headers=headers)
        assert 'operation="coach",outcome="ok"' in metrics.text
    finally:
        app.dependency_overrides.pop(current_actor)
    assert (await client.post(feedback, headers=headers, json={"feedback": "up"})).is_success
    assert not (await client.get(url, headers=headers)).json()["ai_questions"]


# nnkienn: tách lỗi quá giờ và lượt dự phòng có tính phí
@pytest.mark.anyio
async def test_ai_backup_timeout_and_cost(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state
    state.settings = state.settings.model_copy(update={
        "llm_backup_base_url": "https://backup.invalid/v1",
        "llm_backup_provider": "Nhà cung cấp thử nghiệm",
        "ai_prices_per_million": {"paid": (Decimal("0.50"), Decimal(2))},
    })

    # nnkienn: giữ nguyên xử lý timeout của adapter HTTP
    def timeout(request):
        raise httpx.ReadTimeout("test", request=request)

    # nnkienn: API ngoài nhận ngữ cảnh lượt hiện tại và kết quả công cụ, không nhận mã trạng thái
    def backup(request):
        body = request.content.decode()
        assert "Hôm nay còn bao nhiêu calo?" in body and "answered" not in body
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "Mình xem cùng bạn nhé."}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 20},
        })

    async with (
        httpx.AsyncClient(base_url="https://local.invalid",
                          transport=httpx.MockTransport(timeout)) as local,
        httpx.AsyncClient(base_url="https://backup.invalid",
                          transport=httpx.MockTransport(backup)) as external,
    ):
        state.llm = OpenAICompatibleLLM(local, "local")
        state.llm_backup = OpenAICompatibleLLM(external, "paid", provider="backup")
        prefs = "/profiles/me/ai-preferences"
        notice = (await client.get(prefs, headers=headers)).json()["notice"]
        assert (await client.put(prefs, headers=headers, json={
            "notice": notice, "allowed": True,
        })).is_success
        payload = {"message": "Hôm nay còn bao nhiêu calo?"}
        reply = await client.post("/coach/messages", headers=headers, json=payload)
        data = (await client.get(f"/profiles/{profile}/data", headers=headers)).json()
        first, last = sorted(data["ai_calls"], key=lambda row: row["is_answer"])
        assert first["outcome"] == "timeout" and first["cost_usd"] is None
        assert last["id"] == reply.json()["call_id"] and last["provider"] == "backup"
        assert last["tools"] == ["nutrition"] and float(last["cost_usd"]) == 0.000045
        assert last["request_id"] == first["request_id"]
        assert {
            (row["kind"], row["action"], row["version"]) for row in data["consent_events"]
        } >= {("third_party_ai", "granted", notice)}


# nnkienn: rút đồng ý trong lúc đợi model thì không ghi lại bộ nhớ và mã phản hồi
@pytest.mark.anyio
async def test_ai_usage_withdraw_during_reply(auth_case):
    client, mail, _ = auth_case
    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    state = client._transport.app.state

    # nnkienn: mô phỏng yêu cầu rút đồng ý hoàn tất trước khi model trả lời
    async def withdraw(request):
        result = await client.post(
            f"/profiles/{profile}/withdraw-consent", headers=headers,
            json={"password": "MealTest-9876321!"},
        )
        assert result.status_code == 204
        return httpx.Response(200, json={"choices": [{"message": {"content": "Mình xem nhé."}}]})

    async with httpx.AsyncClient(
        base_url="https://test.invalid", transport=httpx.MockTransport(withdraw),
    ) as http:
        state.llm = OpenAICompatibleLLM(http, "test")
        reply = await client.post("/coach/messages", headers=headers,
                                  json={"message": "Gà kho sao cho nhẹ?"})
    assert reply.json()["call_id"] is None
    assert not await state.coach_redis.keys(f"fit:coach-session:{profile}:*")
    data = (await client.get(f"/profiles/{profile}/data", headers=headers)).json()
    assert not data["ai_calls"] and not data["health_consents"]
