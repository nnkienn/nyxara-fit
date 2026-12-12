from datetime import UTC, date, datetime, time
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest

from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.application.push import pending_reminders
from app.application.training import training_plan
from app.domain.health.profile import Plan, PlanSession
from app.domain.ports.health import HealthStore


# nnkienn: phân biệt buổi bỏ lỡ với buổi đã tập hôm nay hoặc trước đó
@pytest.mark.parametrize(("day", "completed", "expected"), [
    (8, True, "done"), (9, True, "done"), (8, False, "missed"),
    (9, False, "today"), (10, False, "upcoming"),
])
def test_session_status(day, completed, expected):
    today = date(2026, 12, 9)
    assert training_plan.session_status(date(2026, 12, day), today, completed) == expected


# nnkienn: cùng một thời điểm nhưng lịch ở Việt Nam đã qua ngày mới
@pytest.mark.anyio
@pytest.mark.parametrize(("zone", "expected"), [("Asia/Ho_Chi_Minh", "missed"), ("UTC", "today")])
async def test_session_status_local_day(monkeypatch, zone, expected):
    # nnkienn: giữ mốc 18 giờ UTC để kiểm tra ranh giới ngày của hồ sơ
    class Clock(datetime):
        # nnkienn: đổi thời điểm cố định sang múi giờ được yêu cầu
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 9, 18, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(training_plan, "datetime", Clock)
    store = AsyncMock()
    store.health_profile.return_value = (SimpleNamespace(timezone=zone), uuid4())
    store.consent_version.return_value = HEALTH_CONSENT_VERSION
    store.latest_screening.return_value = SimpleNamespace(result="ok")
    session = PlanSession(date(2026, 12, 9), (), uuid4())
    store.plan.return_value = Plan(uuid4(), date(2026, 12, 7), (session,), "ok")
    store.workout_days.return_value = {}
    _, _, _, plan = await training_plan.active_plan_locked(store, uuid4())
    assert plan.sessions[0].status == expected


# nnkienn: đến đúng giờ vẫn không tìm lịch hay gửi nhắc nếu thiếu sàng lọc hoặc cần dừng
@pytest.mark.anyio
@pytest.mark.parametrize("screening", [None, SimpleNamespace(result="stop")])
async def test_reminders_require_screening(screening):
    health = Mock(spec=HealthStore)
    health.transaction.return_value = AsyncMock()
    health.consent_version.return_value = HEALTH_CONSENT_VERSION
    health.health_profile.return_value = (
        SimpleNamespace(timezone="Asia/Ho_Chi_Minh", preferred_time=time(7)), uuid4(),
    )
    health.latest_screening.return_value = screening
    push = AsyncMock()
    now = datetime(2026, 12, 7, tzinfo=UTC)
    assert await pending_reminders(health, push, uuid4(), now) is None
    health.latest_screening.assert_awaited_once()
    health.plan.assert_not_awaited()
    push.pending.assert_not_awaited()
