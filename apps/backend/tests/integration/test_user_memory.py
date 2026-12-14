from datetime import UTC, datetime
from uuid import uuid4

import pytest
from test_auth import PASSWORD, bearer, fake_email, login, sign_up, verify
from test_meals import prepare_health, sign_in

from app.application.nutrition import meals as meal_application
from app.domain.ports.llm import ToolReply
from app.infrastructure.adapters.llm.fake import FakeLLM


# nnkienn: sở thích đi qua xác nhận, coach nội bộ, gợi ý bữa, xuất dữ liệu và rút đồng ý
@pytest.mark.anyio
async def test_user_memory_lifecycle(auth_case, monkeypatch):
    # nnkienn: cố định khung giờ gợi ý bữa trưa trong hồ sơ giờ Việt Nam
    class LunchTime(datetime):
        # nnkienn: chuyển mốc UTC cố định sang múi giờ được yêu cầu
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 14, 3, 45, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(meal_application, "datetime", LunchTime)
    client, mail, _ = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mail.code())).status_code == 204
    session = (await login(client, email)).json()
    owner_id, owner = session["profile_id"], bearer(session)
    other_id, other = await sign_in(client, mail)
    url = "/profiles/me/user-memory"
    assert (await client.get(url, headers=owner)).status_code == 409
    await prepare_health(client, owner_id, owner)
    await prepare_health(client, other_id, other)

    # nnkienn: lấy các mã đang lưu qua cùng API mà hai ứng dụng sử dụng
    async def saved(headers):
        response = await client.get(url, headers=headers)
        assert response.status_code == 200, response.text
        assert response.headers["cache-control"] == "no-store"
        return {item["kind"]: item["value"] for item in response.json() if item["value"]}

    assert (await client.put(url + "/usual_dish", headers=owner, json={
        "value": "mon-khong-ton-tai",
    })).status_code == 409
    assert (await client.put(url + "/spice", headers=other, json={
        "value": "mild", "profile_id": owner_id,
    })).status_code == 422
    assert (await client.put(url + "/workout_time", headers=other, json={
        "value": "evening",
    })).status_code == 200

    proposal = await client.post("/coach/messages", headers=owner, json={
        "message": "Mình không ăn cay",
    })
    assert proposal.status_code == 200, proposal.text
    assert proposal.json()["status"] == "review" and not await saved(owner)
    decision = proposal.json()["confirmation_id"]
    denied = await client.post("/coach/messages", headers=other, json={
        "message": "Đồng ý", "decision_id": decision,
    })
    assert denied.json()["status"] == "insufficient"
    cancelled = await client.post("/coach/messages", headers=owner, json={
        "message": "Bỏ qua", "decision_id": decision, "accept": False,
    })
    assert cancelled.json()["status"] == "answered" and not await saved(owner)

    usual = await client.post("/coach/messages", headers=owner, json={
        "message": "Mình hay ăn tôm luộc",
    })
    assert usual.json()["status"] == "review" and not await saved(owner)
    accept = {"message": "Đồng ý", "decision_id": usual.json()["confirmation_id"],
              "operation_id": str(uuid4())}
    confirmed = await client.post("/coach/messages", headers=owner, json=accept)
    replay = await client.post("/coach/messages", headers=owner, json=accept)
    assert replay.json() == confirmed.json() and confirmed.json()["status"] == "answered"
    assert await saved(owner) == {"usual_dish": "tom-luoc"}

    for value in ("hot", "mild"):
        changed = await client.put(url + "/spice", headers=owner, json={"value": value})
        assert changed.status_code == 200, changed.text
    assert await saved(owner) == {"usual_dish": "tom-luoc", "spice": "mild"}
    model = FakeLLM(ToolReply(text="Mình nghe bạn nè."))
    client._transport.app.state.llm = model
    response = await client.post("/coach/messages", headers=owner, json={
        "message": "Mình muốn nghe một mẹo nhỏ.",
    })
    assert response.json()["status"] == "answered"
    assert "thích ăn ít cay" in model.calls[0].system
    assert "hay ăn Tôm luộc" in model.calls[0].system

    suggestions = await client.get("/meals/rescue", headers=owner)
    assert suggestions.status_code == 200, suggestions.text
    assert suggestions.json()["suggestions"][0]["dish_id"] == "tom-luoc"
    removed = await client.put(url + "/spice", headers=owner, json={"value": None})
    assert removed.status_code == 200
    base = f"/profiles/{owner_id}"
    exported = (await client.get(base + "/data", headers=owner)).json()
    entry, = exported["user_memory"]
    assert entry["profile_id"] == owner_id and entry["value"] == "tom-luoc" and entry["updated_at"]
    assert not exported["third_party_ai_consents"]
    assert (await client.get(f"/profiles/{other_id}/data", headers=owner)).status_code == 404
    assert (await client.post(base + "/withdraw-consent", headers=owner, json={
        "password": PASSWORD,
    })).status_code == 204
    assert (await client.get(url, headers=owner)).status_code == 409
    assert (await client.get(base + "/data", headers=owner)).json()["user_memory"] == []
    assert await saved(other) == {"workout_time": "evening"}
