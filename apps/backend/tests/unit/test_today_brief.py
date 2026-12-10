from datetime import date, datetime, timedelta
from uuid import uuid4

from app.application.tracking.today_brief import part_of_day, today_brief
from app.domain.health.profile import HealthProfile, Plan, PlanSession
from app.domain.nutrition.calories import WeighIn

NAM = HealthProfile(
    sex="male", birth_date=date(1998, 3, 10), height_cm=170, weight_kg=78,
    activity_level="light", goal="lose_fat", setting="gym", equipment=frozenset({"dumbbell"}),
    painful_joints=frozenset({"knee", "back"}), level=2, sessions_per_week=3, preferred_time=None,
)
MONDAY = date(2026, 12, 7)
WEDNESDAY_NOON = datetime(2026, 12, 9, 12, 30)


# nnkienn: lộ trình thứ Hai, thứ Tư, thứ Sáu của anh Nam
def plan() -> Plan:
    days = (MONDAY + timedelta(days=offset) for offset in (0, 2, 4))
    sessions = tuple(PlanSession(day, (), uuid4()) for day in days)
    return Plan(uuid4(), MONDAY, sessions, "ok")


# nnkienn: buổi kế tiếp sau hôm nay, chuỗi tính cả tuần trước, cân gần nhất từ nhật ký
def test_next_day_streak_and_weight():
    last_week = MONDAY - timedelta(days=5)
    brief = today_brief(NAM, plan(), WEDNESDAY_NOON, {last_week}, [
        WeighIn(MONDAY, 78.0), WeighIn(MONDAY - timedelta(days=7), 78.6),
    ])
    assert brief.day == date(2026, 12, 9) and brief.part_of_day == "afternoon"
    assert brief.next_day == date(2026, 12, 11) and brief.streak_weeks == 1
    assert (brief.week_completed, brief.week_planned) == (0, 3)
    assert brief.painful_joints == ("back", "knee")
    assert brief.weight.latest == WeighIn(MONDAY, 78.0)


# nnkienn: chưa có lộ trình, buổi tập hay lần cân thì giữ trạng thái chưa có
def test_without_plan_or_logs():
    brief = today_brief(NAM, None, WEDNESDAY_NOON, (), [])
    assert (brief.next_day, brief.streak_weeks, brief.weight.latest) == (None, 0, None)
    assert (brief.week_completed, brief.week_planned) == (0, 0)


# nnkienn: chỉ đếm buổi xong từ thứ Hai tuần này tới hôm nay
def test_week_completed_counts_this_week_only():
    brief = today_brief(NAM, plan(), WEDNESDAY_NOON, {MONDAY - timedelta(days=1), MONDAY}, [])
    assert (brief.week_completed, brief.week_planned, brief.streak_weeks) == (1, 3, 2)


def test_part_of_day_boundaries():
    at = lambda hour: part_of_day(datetime(2026, 12, 9, hour))  # noqa: E731
    assert [at(h) for h in (3, 4, 10, 11, 17, 18, 23)] == [
        "evening", "morning", "morning", "afternoon", "afternoon", "evening", "evening",
    ]
