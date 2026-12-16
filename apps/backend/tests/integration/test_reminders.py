from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession
from test_auth import PASSWORD, bearer, fake_email, login, sign_up, verify
from test_meals import prepare_health
from test_plan_edits import MONDAY, make_plan
from test_plan_edits import monday as monday

from app.application import push
from app.infrastructure.adapters.push.push_store import SQLPushStore
from app.infrastructure.adapters.tracking.models import habit_waterings

URL = "/me/notification-preferences"
FORM = {
    "preferred_time": "10:15", "weekdays": [0, 2, 4], "quiet_start": "22:00",
    "quiet_end": "07:00", "stories": True, "locale": "vi",
}


# nnkienn: giờ nhắc không làm mất lộ trình, mỗi chương chỉ kể trong một lần nhắc
@pytest.mark.anyio
async def test_reminder_story_and_open(auth_case, monday, monkeypatch):
    monkeypatch.setattr(push, "datetime", monday)
    client, _, headers, url, _ = await make_plan(auth_case)
    profile = UUID(url.split("/")[-1])
    await auth_case[2].execute(insert(habit_waterings), [
        {"profile_id": profile, "day": MONDAY.date() - timedelta(days=i), "created_at": MONDAY}
        for i in range(5)
    ])
    assert not (await client.get(URL, headers=headers)).json()["enabled"]
    response = await client.patch(URL, headers=headers, json={
        "action": "enable_local", "revision": 0, "form": FORM,
    })
    assert response.status_code == 200, response.text
    view = response.json()
    assert view["remaining"] == 3 and view["this_device"]
    first = view["next_reminder"]
    base = f"/profiles/{profile}/health"
    health = (await client.get(base, headers=headers)).json()["health"]
    changed = await client.put(base, headers=headers, json={**health, "preferred_time": "10:16"})
    assert changed.status_code == 204
    assert (await client.get(URL, headers=headers)).json()["remaining"] == 3
    assert (await client.put(base, headers=headers, json=health)).status_code == 204
    assert first["story"] == "0.first_butterfly" and "bướm" in first["body"]
    sync = {"action": "sync"}
    for _ in range(2):
        assert (await client.patch(URL, headers=headers, json=sync)).json() == view
    monday.instant = MONDAY + timedelta(minutes=16)
    for key, destination in ((first["id"], "workout"), (str(uuid4()), "home")):
        opened = await client.get(URL, headers=headers, params={"opened": key})
        assert opened.json()["destination"] == destination
    next_view = (await client.patch(URL, headers=headers, json=sync)).json()
    assert next_view["next_reminder"]["day"] == "2026-12-09"
    assert next_view["next_reminder"]["story"] is None
    monday.instant += timedelta(hours=1)
    late = await client.get(URL, headers=headers, params={"opened": first["id"]})
    assert late.json()["destination"] == "home"
    assert (await client.post("/auth/logout", headers=headers)).status_code == 204
    async with AsyncSession(auth_case[2], join_transaction_mode="create_savepoint") as db:
        assert (await SQLPushStore(db).preferences(profile)).session_id is None


# nnkienn: tạm dừng theo múi giờ, không gửi bù và không cho tab cũ bật lại
@pytest.mark.anyio
async def test_reminder_pause_quiet_and_disable(auth_case, monday, monkeypatch):
    monkeypatch.setattr(push, "datetime", monday)
    client, _, headers, _, _ = await make_plan(auth_case)

    # nnkienn: gửi cùng hợp đồng như ứng dụng
    async def change(action, revision, form=None, status=200):
        result = await client.patch(URL, headers=headers, json={
            "action": action, "revision": revision, "form": form,
        })
        assert result.status_code == status, result.text
        return result.json()

    await change("enable_local", 0, {**FORM, "weekdays": [1, 1]}, 422)
    await change("enable_local", 0, {**FORM, "quiet_end": None}, 422)
    quiet = await change("enable_local", 0, {**FORM, "quiet_end": "11:00"})
    assert quiet["reason"] == "quiet" and not quiet["next_reminder"]
    assert (await change("tomorrow", 1))["paused_until"] == "2026-12-07T17:00:00Z"
    saved = await change("save", 2, {**FORM, "weekdays": [0, 4], "stories": False})
    assert saved["next_reminder"]["day"] == "2026-12-11"
    assert (await change("week", 3))["next_reminder"] is None
    assert (await change("resume", 4))["remaining"] == 2
    off = await change("disable_all", 5)
    assert not off["enabled"] and off["next_reminder"] is None
    await change("enable_local", 4, FORM, 409)
    assert not (await client.patch(URL, headers=headers, json={"action": "sync"})).json()["enabled"]


# nnkienn: hai phiên cùng hồ sơ, tắt từ máy khác và xoá tùy chọn khi rút đồng ý
@pytest.mark.anyio
async def test_reminder_transfer_and_withdraw(auth_case):
    client, mail, _ = auth_case
    email = fake_email()
    registration = await sign_up(client, email)
    assert (await verify(client, registration, mail.code())).status_code == 204
    first = (await login(client, email)).json()
    profile = first["profile_id"]
    owner = bearer(first)
    other = bearer((await login(client, email)).json())
    await prepare_health(client, profile, owner)
    enabled = await client.patch(URL, headers=owner, json={
        "action": "enable_local", "revision": 0, "form": FORM,
    })
    assert enabled.json()["this_device"]
    assert not (await client.get(URL, headers=other)).json()["this_device"]
    assert (await client.patch(URL, headers=other, json={
        "action": "disable_device", "revision": 1,
    })).status_code == 409
    transferred = await client.patch(URL, headers=other, json={
        "action": "enable_local", "revision": 1, "form": FORM,
    })
    assert transferred.json()["this_device"]
    assert not (await client.get(URL, headers=owner)).json()["this_device"]
    base = f"/profiles/{profile}"
    data = (await client.get(base + "/data", headers=owner)).json()
    item, = data["notification_preferences"]
    assert item["options"]["weekdays"] == FORM["weekdays"]
    assert "session_id" not in item and "subscription_id" not in item
    withdrawn = await client.post(base + "/withdraw-consent", headers=owner,
                                  json={"password": PASSWORD})
    assert withdrawn.status_code == 204
    assert not (await client.get(URL, headers=other)).json()["enabled"]
    assert not (await client.get(base + "/data", headers=owner)).json()["notification_preferences"]


# nnkienn: dọn endpoint hết phiên ở máy dùng chung và xóa session khi push trả 410
@pytest.mark.anyio
async def test_shared_browser_stale_endpoint_and_410_cleanup(auth_case, monkeypatch):
    from base64 import urlsafe_b64encode

    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

    from app.domain.push import WorkoutReminder

    client, mail, conn = auth_case
    vapid_key = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr(client._transport.app.state, "vapid_key", vapid_key)
    endpoint = f"https://fcm.googleapis.com/fcm/send/{uuid4().hex}"
    browser_key = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(
        Encoding.X962, PublicFormat.UncompressedPoint,
    )
    keys = {
        "p256dh": urlsafe_b64encode(browser_key).decode().rstrip("="),
        "auth": urlsafe_b64encode(b"0123456789abcdef").decode().rstrip("="),
    }

    email_a, email_b = fake_email(), fake_email()
    reg_a = await sign_up(client, email_a)
    assert (await verify(client, reg_a, mail.code())).status_code == 204
    sess_a = (await login(client, email_a)).json()
    headers_a = bearer(sess_a)
    await prepare_health(client, sess_a["profile_id"], headers_a)

    reg_b = await sign_up(client, email_b)
    assert (await verify(client, reg_b, mail.code())).status_code == 204
    sess_b = (await login(client, email_b)).json()
    headers_b = bearer(sess_b)
    await prepare_health(client, sess_b["profile_id"], headers_b)

    sub_a = await client.put("/push-subscriptions", headers=headers_a, json={
        "endpoint": endpoint, "keys": keys, "revision": 0, "form": FORM,
    })
    assert sub_a.status_code == 200, sub_a.text

    # Trong lúc phiên A còn sống, B không được chiếm cùng endpoint.
    blocked = await client.put("/push-subscriptions", headers=headers_b, json={
        "endpoint": endpoint, "keys": keys, "revision": 0, "form": FORM,
    })
    assert blocked.status_code == 409

    # Khi phiên A đã đăng xuất, B dùng lại trình duyệt đăng ký thành công.
    assert (await client.post("/auth/logout", headers=headers_a)).status_code == 204
    sub_b = await client.put("/push-subscriptions", headers=headers_b, json={
        "endpoint": endpoint, "keys": keys, "revision": 0, "form": FORM,
    })
    assert sub_b.status_code == 200, sub_b.text
    sub_b_id = UUID(sub_b.json()["id"])

    # Push service trả 410 -> dọn cả subscription lẫn session_id/subscription_id và tăng revision.
    async with AsyncSession(conn, join_transaction_mode="create_savepoint") as db:
        store = SQLPushStore(db)
        profile_b = UUID(sess_b["profile_id"])
        before = await store.preferences(profile_b)
        pending = await store.pending(profile_b, sub_b_id)
        assert pending is not None
        msg = WorkoutReminder(uuid4(), MONDAY, MONDAY.date(), "Fit", "Tập nhé", None)
        await store.delivery(profile_b, pending, msg, 410)
        after = await store.preferences(profile_b)
        assert after.session_id is None and after.subscription_id is None
        assert after.revision == before.revision + 1
        assert await store.pending(profile_b, sub_b_id) is None


# nnkienn: nhắc cuối ngày dễ thương theo trạng thái ăn/uống thật, tự ẩn khi đã ghi đủ
@pytest.mark.anyio
async def test_daily_checkin_inbox_open_and_skip_when_logged(auth_case, monday, monkeypatch):
    from datetime import UTC, datetime

    from app.infrastructure.adapters.meals.models import meal_logs
    from app.infrastructure.adapters.tracking.models import water_logs

    monkeypatch.setattr(push, "datetime", monday)
    client, _, headers, url, _ = await make_plan(auth_case)
    profile = UUID(url.split("/")[-1])
    checkin_form = {**FORM, "daily_checkin": True, "daily_checkin_time": "20:30"}

    res = await client.patch(URL, headers=headers, json={
        "action": "enable_local", "revision": 0, "form": checkin_form,
    })
    assert res.status_code == 200, res.text
    view = res.json()
    assert view["next_checkin"] is not None
    assert view["next_checkin"]["kind"] == "daily_checkin"
    assert view["next_checkin"]["destination"] == "journal_meal"
    checkin_items = [item for item in view["inbox"] if item["kind"] == "daily_checkin"]
    assert len(checkin_items) == 1
    assert checkin_items[0]["missing"] == "both"
    assert checkin_items[0]["due"] is False

    # Đến 20:35 giờ Việt Nam (13:35 UTC): lời nhắc cuối ngày trở thành due và mở đúng Nhật ký ăn.
    monday.instant = datetime(2026, 12, 7, 13, 35, tzinfo=UTC)
    evening = (await client.get(URL, headers=headers, params={
        "opened": view["next_checkin"]["id"],
    })).json()
    assert evening["destination"] == "journal_meal"
    evening_checkin = [item for item in evening["inbox"] if item["kind"] == "daily_checkin"][0]
    assert evening_checkin["due"] is True
    assert evening_checkin["missing"] == "both"

    # Ghi 1 bữa xác nhận hôm nay -> chỉ còn thiếu nước, đích chuyển sang journal_water.
    await auth_case[2].execute(insert(meal_logs).values(
        id=uuid4(), profile_id=profile, day=MONDAY.date(),
        created_at=MONDAY, confirmed_at=MONDAY, items=[], calories=500, macros={},
    ))
    water_only = (await client.get(URL, headers=headers, params={
        "opened": view["next_checkin"]["id"],
    })).json()
    assert water_only["destination"] == "journal_water"
    water_item = [item for item in water_only["inbox"] if item["kind"] == "daily_checkin"][0]
    assert water_item["missing"] == "water"

    # Ghi thêm nước -> không còn nhắc cuối ngày trong inbox, mở tin cũ về home.
    await auth_case[2].execute(insert(water_logs).values(
        id=uuid4(), profile_id=profile, day=MONDAY.date(), amount_ml=250, created_at=MONDAY,
    ))
    done = (await client.get(URL, headers=headers, params={
        "opened": view["next_checkin"]["id"],
    })).json()
    assert done["destination"] == "home"
    assert not [item for item in done["inbox"] if item["kind"] == "daily_checkin"]
