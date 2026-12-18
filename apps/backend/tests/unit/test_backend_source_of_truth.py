from datetime import UTC, date, datetime, time
from pathlib import Path
from uuid import uuid4

from app.application.coach import CoachAnswer, explicit_tool
from app.application.nutrition.estimates import NutritionQuote
from app.application.nutrition.meals import MealSuggestion
from app.application.push import build_inbox
from app.application.training.training_plan import NO_EXERCISE
from app.domain.billing import Quota
from app.domain.habit_tree import (
    habit_goals,
    habit_tree,
    weekly_garden_message_key,
)
from app.domain.health.profile import (
    HealthProfile,
    HealthStatus,
    Screening,
)
from app.domain.health.safety import urgent_advice
from app.domain.nutrition.dishes import dish_serving
from app.domain.nutrition.energy import activity_day
from app.domain.nutrition.meal_rescue import next_rescue_change
from app.domain.nutrition.meals import (
    DailyMeals,
    FoodLabel,
    Meal,
    MealGroup,
    MealItem,
    MealMacros,
    MealsWithoutTarget,
    meal_warnings,
)
from app.domain.nutrition.targets import BodyProfile
from app.domain.push import (
    DailyLogStatus,
    ReminderState,
    reminder_available_actions,
    reminder_status_state,
)
from app.domain.tracking import WaterDay
from app.domain.training.catalog import translate_explanation
from app.domain.training.exercises import Slot, TrainingConstraints, select_exercises
from app.domain.training.progression import Prescription
from app.domain.training.workout import (
    TodayWorkout,
    Workout,
    WorkoutExercise,
    workout_view,
)
from app.infrastructure.adapters.exercises.catalog import load_catalog
from app.presentation.api.routes.health_profiles import HealthProfileInput


# nnkienn: xác nhận toàn bộ 60 bài trong fixture đã có bản tiếng Anh và câu NO_EXERCISE khớp dịch
def test_exercise_catalog_en_and_explanations() -> None:
    path = Path("/workspace/data/fixtures/exercises.json")
    entries = load_catalog(path)
    assert len(entries) == 60
    assert all(entry.exercise.name_en for entry in entries)
    assert all(entry.guide.steps_en for entry in entries)
    assert all(entry.guide.common_mistake_en for entry in entries)
    assert translate_explanation(NO_EXERCISE) != NO_EXERCISE

    # nnkienn: người mới tập tại nhà không dụng cụ vẫn có đủ bài Gập hông, Đẩy và Giữ thân
    beginner_home = TrainingConstraints("home", frozenset(), 1, frozenset(), "ok")
    slots = [Slot("hinge"), Slot("push"), Slot("core")]
    selected = select_exercises(entries, beginner_home, slots)
    assert all(result.candidates for result in selected)
    assert {result.candidates[0].id for result in selected} == {
        "bodyweight-hinge", "wall-push-up", "dead-bug",
    }

    # nnkienn: câu hỏi tiếng Anh khớp đúng công cụ và thông báo khẩn cấp đúng ngôn ngữ
    assert explicit_tool("Which exercises are in my workout today?") == "today"
    assert explicit_tool("How many calories do I have left today?") == "nutrition"
    assert explicit_tool("How is my week going?") == "week"
    assert "Stop exercising" in urgent_advice("en")
    assert "Dừng tập" in urgent_advice("vi")


# nnkienn: kiểm tra tiến độ buổi tập, cta và các cờ an toàn do backend tính sẵn
def test_today_workout_derived_fields() -> None:
    items = (
        WorkoutExercise(
            "squat", "bodyweight-squat", "Squat", NO_EXERCISE,
            sets_completed=2, prescription=Prescription(2, 8, 12, None, 0),
            name_en="Bodyweight squat",
        ),
        WorkoutExercise(
            "push", "incline-push-up", "Chống đẩy", NO_EXERCISE,
            sets_completed=0, prescription=Prescription(2, 8, 12, None, 0),
            name_en="Incline push-up",
        ),
    )
    state = Workout(items=items, position=1, revision=2)
    view = workout_view(date(2026, 12, 18), uuid4(), state)
    assert view.cta is not None and view.cta.active and view.cta.destination == "workout"
    assert view.is_last_exercise is True
    assert view.confirm_advance is True
    assert view.session_progress is not None
    assert view.session_progress.completed_sets == 2
    assert view.session_progress.target_sets == 4
    assert view.session_progress.progress_pct == 50
    assert view.session_progress.all_done is False
    assert view.session_exercises[0].progress_pct == 100
    assert view.session_exercises[1].progress_pct == 0

    stopped = TodayWorkout(date(2026, 12, 18), "stopped", stopped="urgent")
    assert stopped.is_emergency is True
    assert stopped.can_clear_stop is True
    screened = TodayWorkout(date(2026, 12, 18), "stopped", stopped="screening")
    assert screened.can_clear_stop is False


# nnkienn: kiểm tra tỷ lệ calo, macro, meal_slots, recipe eligibility và direction cảnh báo
def test_nutrition_and_water_derived_fields() -> None:
    label = FoodLabel(
        "Cơm", 130, 100, "g", macros=MealMacros(2.7, 0.3, 28), barcode="8934567890123",
    )
    item1 = MealItem(label, 150, 195, MealMacros(4.05, 0.45, 42))
    item2 = MealItem(label, 100, 130, MealMacros(2.7, 0.3, 28))
    meal = Meal(
        uuid4(), date(2026, 12, 18), datetime.now(UTC), (item1, item2), 325, meal_type="lunch",
    )
    assert meal.can_save_as_recipe is True
    single = Meal(uuid4(), date(2026, 12, 18), datetime.now(UTC), (item1,), 195)
    assert single.can_save_as_recipe is False

    daily = DailyMeals(
        date(2026, 12, 18), 2000, 1000, 1000, 1, (meal,),
        MealMacros(100, 60, 200), MealMacros(50, 30, 100), MealMacros(50, 30, 100),
        (MealGroup("lunch", 325, 1),), 200, True, 50.0,
    )
    assert daily.calorie_progress == 0.5
    assert daily.is_over_target is False
    assert daily.show_protein_shortfall is True
    assert daily.macro_progress.protein_g == 0.5
    assert [slot.meal_type for slot in daily.meal_slots] == [
        "breakfast", "lunch", "dinner", "snack",
    ]
    assert len(daily.meal_slots[1].meals) == 1

    paused = MealsWithoutTarget(
        date(2026, 12, 18), 325, 1, (meal,), MealMacros(6.75, 0.75, 70),
        (MealGroup("lunch", 325, 1),), target_status="unsafe_goal",
    )
    assert paused.goal_paused is True

    warnings = meal_warnings((MealItem(label, 10, 13, standard_amount=100),), 0)
    assert warnings[0].direction == "low"

    quote = NutritionQuote("review", item1)
    assert quote.draft_source == "barcode"

    serving = dish_serving(label, "tô", 300, "medium")
    assert serving.is_default is True

    suggestion = MealSuggestion("Phở", dish_id="pho-bo", portions=(serving,))
    assert suggestion.item_kind == "dish"
    assert suggestion.is_reviewable is True
    assert suggestion.max_quantity == 100.0

    water = WaterDay.from_logs(date(2026, 12, 18), 2000, 8, ())
    assert water.goal_reached is True
    assert water.presets_ml == (125, 250, 500)
    assert len(water.glasses) == 8 and all(g.fill == 1.0 for g in water.glasses)

    assert next_rescue_change(datetime(2026, 12, 18, 9, 0, tzinfo=UTC)) > datetime(
        2026, 12, 18, 9, 0, tzinfo=UTC,
    )


# nnkienn: kiểm tra cây thói quen, cổng hồ sơ, goal=other, hộp chuông, coach và billing
def test_habit_profile_push_coach_and_billing_fields() -> None:
    goals = habit_goals(1500, 1, True, "complete", None)
    tree = habit_tree(date(2026, 12, 18), 10, date(2026, 12, 16), goals, stage_grew=True)
    assert tree.goals.water.progress == 0.75
    assert tree.next_task == "water"
    assert tree.is_quiet is False
    assert tree.stage_grew is True
    assert tree.props.has_yard is True
    assert tree.props.has_sunshine is True
    assert weekly_garden_message_key(2, 3, 20, 5) == "week_together"
    assert weekly_garden_message_key(0, 0, 0, 0) == "week_start"

    raw = HealthProfileInput(
        sex="male", birth_date=date(1995, 5, 1), height_cm=172, weight_kg=68,
        activity_level="moderate", goal="other", goal_note="Chạy 5km khỏe hơn",
        setting="park", setting_note="Công viên Thống Nhất", equipment=frozenset(),
        painful_joints=frozenset(), level=1, sessions_per_week=3,
    )
    profile = raw.to_domain()
    assert profile.goal == "stay_healthy"
    assert profile.display_goal == "other"
    assert profile.goal_note == "Chạy 5km khỏe hơn"

    screening = Screening(uuid4(), "caution", "Tập nhẹ", datetime.now(UTC))
    status = HealthStatus("ready", "ready", "2026-12-03", profile, screening, has_active_plan=False)
    assert status.active_gate == "ready"
    assert status.workout_gate == "needs_plan"
    assert status.caution_advice == "Tập nhẹ"
    assert "screening" in status.available_settings_sections
    assert "screening" not in status.simple_settings_sections
    assert len(status.options.screening_questions) == 9

    assert reminder_available_actions(True, False, False) == (
        "enable", "tomorrow", "week", "disable_all",
    )
    assert reminder_status_state(True, True, False, "scheduled") == "active"

    state = ReminderState(read_inbox_ids=("workout:2026-12-18",))
    inbox = build_inbox(
        HealthProfile(
            "male", date(1995, 1, 1), 170, 65, "light", "maintain", "home",
            frozenset(), frozenset(), 1, 3, time(18, 0),
        ),
        [date(2026, 12, 18)], state, date(2026, 12, 18), DailyLogStatus(True, True),
        datetime(2026, 12, 18, 12, 0, tzinfo=UTC),
    )
    assert len(inbox) == 1 and inbox[0].is_read is True

    assert CoachAnswer("review", "Xem lại").review_destination == "journal"
    assert Quota(10, 3, 7).remaining_ratio == 0.7

    body = BodyProfile("male", 30, 170, 65, "light", "maintain")
    day = activity_day(date(2026, 12, 18), body, (), {}, [])
    assert day.goal_reached is False
    assert any(
        spec.kind == "pickleball" and not spec.intensity_required for spec in day.options.kinds
    )
