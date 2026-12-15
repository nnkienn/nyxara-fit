from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.application.training import exercise_swaps
from app.application.training.today_workout import select_next_workout
from app.application.training.training_plan import Plan, PlanSession
from app.domain.errors import HealthConflict
from app.domain.health.profile import PlanItem
from app.domain.training.progression import LoadDecision, Prescription, SetLog
from app.domain.training.workout import (
    Workout,
    WorkoutExercise,
    advance_workout,
    workout_completion,
    workout_view,
)

NOW = datetime(2026, 12, 9, 3, tzinfo=UTC)
DOSE = Prescription(2, 6, 8, 5, 1)
ITEM = WorkoutExercise("push", "pushup", "Chống đẩy", "", prescription=DOSE)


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


# nnkienn: tập lại từ bài đầu, giữ nguyên chặn an toàn và buổi đã ghi
def test_restart_empty_workout():
    ended = Workout((ITEM,), position=1, revision=3, finished_at=NOW, effort=1)
    later = NOW + timedelta(hours=1)
    restarted = advance_workout(ended, "start", later, None)
    assert restarted.phase() == "exercise" and restarted.position == 0
    assert restarted.started_at == restarted.exercise_started_at == later
    assert restarted.effort is None and not restarted.ended_early
    for blocked in (replace(ended, stopped="pain"), replace(ended, pain_reports=1),
                    replace(ended, pain_exercise_ids=frozenset({"pushup"})),
                    replace(ended, items=()), replace(ended, previous_sets=1)):
        assert workout_view(NOW.date(), uuid4(), blocked).primary_action is None
        with pytest.raises(HealthConflict):
            advance_workout(blocked, "start", later, None)


# nnkienn: không mời tập dư, chuyển bài cuối sang đánh giá mức mệt
def test_rest_actions():
    first = advance_workout(Workout((ITEM,), revision=1), "record_set", NOW, None)
    view = workout_view(NOW.date(), uuid4(), first)
    assert (view.remaining_sets, view.primary_action) == (1, "resume")
    assert first.is_partial() is False
    resumed = advance_workout(first, "resume", NOW, None)
    second = advance_workout(resumed, "record_set", NOW, None)
    view = workout_view(NOW.date(), uuid4(), second)
    assert (view.remaining_sets, view.primary_action) == (0, "finish")
    effort = advance_workout(second, view.primary_action, NOW, None)
    assert effort.phase() == "effort"
    assert not advance_workout(effort, "finish", NOW, 2).is_partial()
    assert replace(first, finished_at=NOW).is_partial()
    no_dose = replace(ITEM, prescription=None, sets_completed=1)
    with pytest.raises(HealthConflict):
        advance_workout(replace(resumed, items=(no_dose,)), "record_set", NOW, None,
                        SetLog(8, 5), DOSE)


# nnkienn: giữ bài trước khi đổi, không báo vượt lần trước khi thiếu hiệp hoặc giảm tạ
def test_completion_after_swap():
    previous = replace(ITEM, sets_completed=1, sets=(SetLog(8, 5),))
    history = [(NOW.date() - timedelta(days=1), Workout((previous,), finished_at=NOW))]
    new = replace(ITEM, exercise_id="wall", sets_completed=1)
    for item in (replace(previous, sets=(SetLog(10, 4),)), replace(previous, sets_completed=2)):
        session = Workout((new,), previous_sets=item.sets_completed, past_exercises=(item,),
                          finished_at=NOW)
        summary = workout_completion(NOW.date(), session, history, 3, None, True)
        assert summary.completed_exercises == summary.week_completed == 2
        assert summary.completed_sets == 1 + item.sets_completed
        assert summary.highlight.kind == "returned_exercise"
        assert summary.garden_change == "none" and summary.next_session is None


# nnkienn: giữ nguyên quyết định của hàm lõi và không bịa mức mệt cho buổi kết thúc sớm
def test_load_change(monkeypatch):
    decision = LoadDecision("hold", DOSE, "Giữ mức")
    fake = Mock(return_value=decision)
    monkeypatch.setattr(exercise_swaps, "next_load", fake)
    item = replace(ITEM, sets_completed=1, sets=(SetLog(8, 5),))
    session = Workout((item,), finished_at=NOW, ended_early=True)
    assert not exercise_swaps.training_progress([(NOW.date(), session)])
    changes = exercise_swaps.training_progress([(NOW.date(), replace(session, effort=2))])
    fake.assert_called_once()
    assert changes[item.exercise_id].previous == DOSE
    assert changes[item.exercise_id].decision == decision
