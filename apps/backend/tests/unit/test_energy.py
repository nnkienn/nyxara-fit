from dataclasses import replace
from datetime import UTC, date, datetime, timedelta

from app.domain.nutrition.energy import (
    NutritionDay,
    energy_expenditure,
    nutrition_day,
    summarize_nutrition,
    workout_energy,
)
from app.domain.nutrition.targets import BodyProfile
from app.domain.training.workout import Workout, WorkoutExercise, advance_workout


# nnkienn: tính tay nền 1.896 kcal và phần tập 61,25 kcal từ hai mức MET
def test_energy_expenditure():
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    assert energy_expenditure(body, []) == 1896
    assert energy_expenditure(body, [(3, 600), (4, 600)]) == 1957


# nnkienn: ghi thời gian tại start/next và giữ bản ghi cũ thiếu thời gian
def test_record_workout_duration():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    workout = advance_workout(Workout((WorkoutExercise("squat", "chair", "Ghế", ""),)),
                              "start", now, None)
    assert workout.started_at == now
    workout = advance_workout(replace(workout, revision=1), "record_set",
                              now + timedelta(minutes=8), None)
    workout = advance_workout(workout, "next", now + timedelta(minutes=10), None)
    workout = advance_workout(workout, "finish", now + timedelta(minutes=11), 2)
    assert workout.items[0].elapsed_seconds == 600
    assert workout_energy(body, [workout], {"chair": 3.0}) == (1921, True)


# nnkienn: chặn 3 giờ để app mở và giới hạn 8 bài xuống tối đa 120 phút mỗi buổi
def test_workout_energy_caps_exercise_and_session():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    idle = WorkoutExercise("squat", "chair", "Ghế", "", sets_completed=1, elapsed_seconds=10_800)
    assert workout_energy(body, [Workout((idle,), finished_at=now)], {"chair": 3.0}) == (1945, True)

    items = tuple(replace(idle, exercise_id=f"chair-{i}", elapsed_seconds=1200) for i in range(8))
    workout = Workout(items, finished_at=now)
    met = {item.exercise_id: 3.0 for item in items}
    assert workout_energy(body, [workout], met) == (2190, True)
    met[items[-1].exercise_id] = 5.0
    assert workout_energy(body, [workout], met) == (2227, True)


# nnkienn: chạm đúng hai biên và bỏ ngày chưa có bữa ra khỏi tổng nạp trừ tiêu hao
def test_weekly_nutrition_counts_only_logged_days():
    day = date(2026, 12, 10)
    points = (
        nutrition_day(day, 2000, 1800, 1900),
        nutrition_day(day, 2000, 2200, 2000),
        nutrition_day(day, 2000, 2201, 2500),
        NutritionDay(day, "unlogged"),
    )
    assert [point.status for point in points] == [
        "within_target", "within_target", "outside_target", "unlogged",
    ]
    week = summarize_nutrition(points)
    assert (week.days_in_target, week.days_logged, week.net_calories) == (2, 3, -199)
    assert summarize_nutrition((points[-1],)).net_calories is None
