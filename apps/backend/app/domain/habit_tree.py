from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from app.domain.tracking import WATER_TRACKING_GOAL_ML
from app.domain.training.workout import Phase, StopReason

TreeStage = Literal["seed", "sprout", "sapling", "tree", "blossom", "fruit"]
TreeMood = Literal["happy", "waiting"]
WorkoutGoalState = Literal["pending", "complete", "rest_day", "skipped", "stopped", "screening"]
StoryKey = Literal[
    "fit_bag", "first_leaves", "pink_pot", "first_butterfly", "as_tall_as_fit",
    "window_yard", "first_flower", "green_apple", "first_harvest", "wider_yard",
    "garden_bench", "next_harvest",
]
Speaker = Literal["fit", "tree"]
Scene = Literal["window", "yard", "garden", "bench"]
CYCLE = 21
STAGE_DAYS: tuple[tuple[TreeStage, int], ...] = (
    ("seed", 0), ("sprout", 1), ("sapling", 3), ("tree", 7), ("blossom", 14), ("fruit", 18),
)
STORIES: tuple[tuple[int, StoryKey, Speaker, Scene], ...] = (
    (0, "fit_bag", "fit", "window"),
    (1, "first_leaves", "tree", "window"),
    (3, "pink_pot", "fit", "window"),
    (5, "first_butterfly", "tree", "window"),
    (7, "as_tall_as_fit", "fit", "window"),
    (10, "window_yard", "fit", "yard"),
    (14, "first_flower", "tree", "yard"),
    (18, "green_apple", "fit", "yard"),
    (21, "first_harvest", "fit", "garden"),
    (28, "wider_yard", "fit", "garden"),
    (35, "garden_bench", "tree", "bench"),
    (42, "next_harvest", "fit", "bench"),
)
MEAL_GOAL = 1


# nnkienn: cây thói quen — tiến độ một việc đếm được trong ngày
@dataclass(frozen=True)
class GoalCount:
    done: bool
    current: int
    target: int
    remaining: int


# nnkienn: cây thói quen — trạng thái vận động hôm nay
@dataclass(frozen=True)
class WorkoutGoal:
    done: bool
    state: WorkoutGoalState


# nnkienn: cây thói quen — ba việc của ngày: nước, ghi bữa, vận động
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
    next_stage: TreeStage
    waterings_to_next: int
    cycle_number: int
    cycle_waterings: int
    mature_tree_count: int
    story_key: StoryKey
    speaker: Speaker
    scene: Scene
    returning: bool
    watered_today: bool
    can_water: bool
    mood: TreeMood
    goals: HabitGoals
    goals_left: int


# nnkienn: cây thói quen — chỉ thưởng việc GHI bữa, không thưởng ăn ít
def habit_goals(
    water_ml: int, confirmed_meals: int, active: bool, status: Phase, stopped: StopReason | None,
) -> HabitGoals:
    state: WorkoutGoalState
    if status == "stopped":
        state = "screening" if stopped == "screening" else "stopped"
    elif status in ("rest_day", "skipped"):
        state = status
    else:
        state = "complete" if status == "complete" or active else "pending"
    return HabitGoals(
        GoalCount(water_ml >= WATER_TRACKING_GOAL_ML, water_ml, WATER_TRACKING_GOAL_ML,
                  max(0, WATER_TRACKING_GOAL_ML - water_ml)),
        GoalCount(confirmed_meals >= MEAL_GOAL, confirmed_meals, MEAL_GOAL,
                  max(0, MEAL_GOAL - confirmed_meals)),
        WorkoutGoal(state != "pending", state),
    )


# nnkienn: cùng một vòng đời cho vườn hôm nay và thẻ cuối tuần
@dataclass(frozen=True)
class GardenProgress:
    mature_tree_count: int
    cycle_waterings: int
    stage_index: int
    story_key: StoryKey
    speaker: Speaker
    scene: Scene


# nnkienn: thu hoạch xong gieo ngay hạt mới, lặp ba chương cuối từ cây thứ ba
def garden_progress(watered_days: int) -> GardenProgress:
    mature, age = divmod(watered_days, CYCLE)
    index = max(i for i, (_, days) in enumerate(STAGE_DAYS) if age >= days)
    chapter = watered_days if watered_days < 28 else 28 + (watered_days - 28) % CYCLE
    _, key, speaker, scene = next(story for story in reversed(STORIES) if chapter >= story[0])
    return GardenProgress(mature, age, index, key, speaker, scene)


# nnkienn: đón người quay lại sau ngày bỏ lỡ, giữ nguyên tiến độ tích lũy
def habit_tree(
    today: date, watered_days: int, last_watered: date | None, goals: HabitGoals,
) -> HabitTree:
    progress = garden_progress(watered_days)
    index = progress.stage_index
    upcoming, threshold = STAGE_DAYS[(index + 1) % len(STAGE_DAYS)]
    watered_today = last_watered == today
    return HabitTree(
        day=today, watered_days=watered_days, stage=STAGE_DAYS[index][0], stage_index=index,
        next_stage=upcoming, waterings_to_next=(threshold or CYCLE) - progress.cycle_waterings,
        cycle_number=progress.mature_tree_count + 1, cycle_waterings=progress.cycle_waterings,
        mature_tree_count=progress.mature_tree_count, story_key=progress.story_key,
        speaker=progress.speaker, scene=progress.scene,
        returning=last_watered is not None and last_watered < today - timedelta(days=1),
        watered_today=watered_today, can_water=goals.left == 0 and not watered_today,
        mood="happy" if watered_today else "waiting", goals=goals, goals_left=goals.left,
    )
