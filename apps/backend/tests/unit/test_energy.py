from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

from app.domain.nutrition.energy import (
    ACTIVITY_MET,
    NutritionDay,
    activity_day,
    activity_kcal,
    energy_expenditure,
    nutrition_day,
    summarize_nutrition,
    workout_energy,
)
from app.domain.nutrition.targets import BodyProfile
from app.domain.tracking import ActivityEntry, FreeActivity
from app.domain.training.workout import Workout, WorkoutExercise, advance_workout


# nnkienn: tính tay nền 1.896 kcal và phần tập 61,25 kcal từ hai mức MET
def test_energy_expenditure():
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    assert energy_expenditure(body, []) == 1896
    assert energy_expenditure(body, [(3, 600), (4, 600)]) == 1957


# nnkienn: chỉ cộng thời gian đến hiệp đã ghi, loại cả hai khoảng nghỉ
def test_record_workout_duration():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    workout = advance_workout(Workout((WorkoutExercise("squat", "chair", "Ghế", ""),)),
                              "start", now, None)
    assert workout.started_at == now
    workout = advance_workout(replace(workout, revision=1), "record_set",
                              now + timedelta(minutes=8), None)
    workout = advance_workout(workout, "resume", now + timedelta(minutes=15), None)
    workout = advance_workout(workout, "record_set", now + timedelta(minutes=17), None)
    workout = advance_workout(workout, "next", now + timedelta(minutes=60), None)
    workout = advance_workout(workout, "finish", now + timedelta(minutes=61), 2)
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


# nnkienn: kiểm đủ 21 mức MET, tính theo BMR mọi độ tuổi ≥18, làm tròn nửa lên và trần từng lần
def test_free_activity_energy():
    assert ACTIVITY_MET == {
        ("walking", "light"): 2.8, ("walking", "moderate"): 3.8, ("walking", "vigorous"): 4.8,
        ("running", "light"): 6.0, ("running", "moderate"): 8.5, ("running", "vigorous"): 9.3,
        ("cycling", "light"): 4.0, ("cycling", "moderate"): 8.0, ("cycling", "vigorous"): 10.0,
        ("dancing", "light"): 3.0, ("dancing", "moderate"): 5.0, ("dancing", "vigorous"): 7.3,
        ("swimming", "light"): 6.0, ("swimming", "moderate"): 8.0, ("swimming", "vigorous"): 9.8,
        ("pickleball", "light"): 4.0, ("pickleball", "moderate"): 5.5,
        ("pickleball", "vigorous"): 7.0,
        ("other", "light"): 3.0, ("other", "moderate"): 4.8, ("other", "vigorous"): 7.0,
    }
    now = datetime(2026, 12, 7, tzinfo=UTC)
    body = BodyProfile("male", 25, 172, 60, "active", "maintain")
    run = FreeActivity(uuid4(), now.date(), "running", 30, "moderate", None, now)
    assert activity_kcal(run, replace(body, age=17)) is None
    assert activity_kcal(run, replace(body, age=18)) == 248
    assert activity_kcal(run, body) == 243
    senior = BodyProfile("female", 65, 155, 58, "light", "stay_healthy")
    assert activity_kcal(run, senior) == 166
    assert activity_kcal(run, replace(body, weight_kg=0)) is None
    assert activity_kcal(replace(run, minutes=20), body) == 162
    assert activity_kcal(replace(run, minutes=121), body) == 972
    assert activity_kcal(replace(run, intensity="light"), body) == 162
    assert activity_kcal(replace(run, kind="pickleball"), body) == 146
    assert activity_kcal(replace(run, kind="other", name="Leo núi"), body) == 123
    for kind in ("other", "pickleball"):
        assert activity_kcal(replace(run, kind=kind, intensity=None), body) is None
    item = WorkoutExercise("squat", "chair", "Ghế", "", sets_completed=1, elapsed_seconds=600)
    stopped = Workout((item,), finished_at=now, stopped="pain")
    assert workout_energy(body, [stopped], {"chair": 3}, [run, run]) == (
        energy_expenditure(body, []) + 486, False,
    )


# nnkienn: tổng vận động loại nền, buổi trống và dừng an toàn, giữ phút thiếu MET
def test_activity_day():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    body = BodyProfile("male", 40, 172, 70, "active", "maintain")
    item = WorkoutExercise("squat", "chair", "Ghế", "", sets_completed=1, elapsed_seconds=600)
    workout = Workout((item,), finished_at=now)
    run = ActivityEntry(uuid4(), now.date(), "running", 30, "moderate", None, now, 276)
    met = {"chair": 3.0}
    empty = activity_day(now.date(), body, [replace(workout, stopped="pain"),
                                            Workout((), finished_at=now)], met, [])
    assert (empty.minutes, empty.estimated_kcal, empty.partial) == (0, None, False)
    assert empty.progress == 0
    short = replace(run, minutes=4, estimated_kcal=37)
    assert activity_day(now.date(), body, [], met, [short]).progress == 0.4
    brief = replace(workout, items=(replace(item, elapsed_seconds=60),))
    assert activity_day(now.date(), body, [brief], met, []).progress == 1
    total = activity_day(now.date(), body, [workout], met, [run])
    assert total.progress == 1
    assert (total.minutes, total.estimated_kcal, total.partial) == (40, 301, False)
    partial = activity_day(now.date(), body, [workout], {}, [run])
    assert (partial.minutes, partial.estimated_kcal, partial.partial) == (40, 276, True)
