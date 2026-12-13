from datetime import date, timedelta
from uuid import uuid4

from app.application.training.today_workout import select_next_workout
from app.application.training.training_plan import Plan, PlanSession
from app.domain.health.profile import PlanItem
from app.domain.training.progression import Prescription


# nnkienn: bỏ qua hôm nay, ngày cũ và buổi tương lai chưa có bài có thể tập
def test_select_next_workout():
    today = date(2026, 12, 8)
    dose = Prescription(3, 8, 12, 5, 1)
    exercise = PlanItem("push", "wall-pushup", "Chống đẩy vào tường", "", 0, dose)
    blocked = PlanItem("push", "pushup", "Chống đẩy", "", 0)
    empty = PlanItem("core", None, None, "", 1)
    flags = dict(status="upcoming", can_reschedule=True, can_undo_skip=False)
    sessions = (
        PlanSession(today + timedelta(days=3), (exercise,), uuid4(), **flags),
        PlanSession(today, (exercise,), uuid4(), **flags),
        PlanSession(today + timedelta(days=1), (blocked, empty), uuid4(), **flags),
        PlanSession(today - timedelta(days=1), (exercise,), uuid4(), **flags),
        PlanSession(today + timedelta(days=2), (empty, exercise), uuid4(), **flags),
    )
    plan = Plan(uuid4(), today - timedelta(days=1), sessions=sessions, screening="ok",
                available_days=())
    result = select_next_workout(plan, today, frozenset({"pushup"}))
    assert result is not None
    session, items = result
    assert session.day == today + timedelta(days=2)
    assert [(item.exercise_id, item.prescription) for item in items] == [("wall-pushup", dose)]
    assert select_next_workout(plan, today, frozenset({"pushup", "wall-pushup"})) is None
    assert select_next_workout(plan, today + timedelta(days=3), frozenset()) is None
