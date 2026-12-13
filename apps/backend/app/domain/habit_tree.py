from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from app.domain.tracking import WATER_TRACKING_GOAL_ML
from app.domain.training.workout import Phase

TreeStage = Literal["seed", "sprout", "sapling", "tree", "blossom", "fruit"]
TreeMood = Literal["happy", "waiting", "crying"]
WorkoutGoalState = Literal["pending", "complete", "rest", "stopped"]
# nnkienn: cây thói quen — số ngày tưới (cộng dồn, không cần liên tiếp) để lên từng mốc
STAGE_DAYS: tuple[tuple[TreeStage, int], ...] = (
    ("seed", 0), ("sprout", 1), ("sapling", 3), ("tree", 7), ("blossom", 14), ("fruit", 21),
)
MEAL_GOAL = 1
# nnkienn: ngày nghỉ theo lộ trình và buổi dừng vì an toàn vẫn tính là xong, không ép tập khi đau
WORKOUT_GOAL: dict[Phase, WorkoutGoalState] = {
    "no_plan": "rest", "rest_day": "rest", "no_exercises": "rest", "complete": "complete",
    "stopped": "stopped", "ready": "pending", "exercise": "pending", "rest": "pending",
    "effort": "pending", "ended": "pending",
}


# nnkienn: cây thói quen — tiến độ một việc đếm được trong ngày
@dataclass(frozen=True)
class GoalCount:
    done: bool
    current: int
    target: int
    remaining: int


# nnkienn: cây thói quen — trạng thái buổi tập hôm nay theo lộ trình
@dataclass(frozen=True)
class WorkoutGoal:
    done: bool
    state: WorkoutGoalState


# nnkienn: cây thói quen — ba việc của ngày: nước, ghi bữa, buổi tập theo lịch
@dataclass(frozen=True)
class HabitGoals:
    water: GoalCount
    meals: GoalCount
    workout: WorkoutGoal

    @property
    def left(self) -> int:
        return [self.water.done, self.meals.done, self.workout.done].count(False)


# nnkienn: cây thói quen — số, trạng thái và số việc còn thiếu do backend tính sẵn
@dataclass(frozen=True)
class HabitTree:
    day: date
    watered_days: int
    stage: TreeStage
    stage_index: int
    next_stage: TreeStage | None
    waterings_to_next: int | None
    watered_today: bool
    can_water: bool
    mood: TreeMood
    goals: HabitGoals
    goals_left: int


# nnkienn: cây thói quen — chỉ thưởng việc GHI bữa, không thưởng ăn ít
def habit_goals(water_ml: int, confirmed_meals: int, workout: Phase) -> HabitGoals:
    state = WORKOUT_GOAL[workout]
    return HabitGoals(
        GoalCount(water_ml >= WATER_TRACKING_GOAL_ML, water_ml, WATER_TRACKING_GOAL_ML,
                  max(0, WATER_TRACKING_GOAL_ML - water_ml)),
        GoalCount(confirmed_meals >= MEAL_GOAL, confirmed_meals, MEAL_GOAL,
                  max(0, MEAL_GOAL - confirmed_meals)),
        WorkoutGoal(state != "pending", state),
    )


# nnkienn: cây thói quen — cây không bao giờ tụt mốc; lỡ ngày thì khóc nhưng giữ nguyên độ lớn
def habit_tree(
    today: date, watered_days: int, last_watered: date | None, goals: HabitGoals,
) -> HabitTree:
    index = max(i for i, (_, days) in enumerate(STAGE_DAYS) if watered_days >= days)
    upcoming = STAGE_DAYS[index + 1] if index + 1 < len(STAGE_DAYS) else None
    watered_today = last_watered == today
    mood: TreeMood = (
        "happy" if watered_today
        else "crying" if last_watered is not None and last_watered < today - timedelta(days=1)
        else "waiting"
    )
    return HabitTree(
        today, watered_days, STAGE_DAYS[index][0], index,
        upcoming[0] if upcoming else None, upcoming[1] - watered_days if upcoming else None,
        watered_today,
        goals.left == 0 and not watered_today, mood, goals, goals.left,
    )
