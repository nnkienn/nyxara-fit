from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

from app.domain.tracking import WATER_TRACKING_GOAL_ML
from app.domain.training.workout import Phase, StopReason

TreeStage = Literal["seed", "sprout", "sapling", "tree", "blossom", "fruit"]
TreeMood = Literal["happy", "waiting"]
WorkoutGoalState = Literal["pending", "complete", "rest_day", "skipped", "stopped", "screening"]
GardenTaskKey = Literal["water", "meals", "workout"]
GardenMessageKey = Literal[
    "week_together", "week_trained", "week_watered", "week_moved", "week_meals", "week_start",
]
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
STAGE_ORDER: tuple[TreeStage, ...] = tuple(stage for stage, _ in STAGE_DAYS)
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
    progress: float = 0.0

    def __post_init__(self) -> None:
        if self.progress == 0.0 and self.target > 0 and self.current > 0:
            object.__setattr__(self, "progress", min(1.0, self.current / self.target))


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

    # nnkienn: thứ tự gợi ý việc tiếp theo theo đúng ưu tiên nước → bữa ăn → vận động
    @property
    def next_task(self) -> GardenTaskKey | None:
        if not self.water.done:
            return "water"
        if not self.meals.done:
            return "meals"
        if not self.workout.done:
            return "workout"
        return None


# nnkienn: đạo cụ khung cảnh vườn do backend suy ra từ chương truyện và việc đã xong
@dataclass(frozen=True)
class GardenProps:
    has_yard: bool = False
    has_bench: bool = False
    has_butterfly: bool = False
    has_breeze: bool = False
    has_sunshine: bool = False
    has_dew: bool = False


# nnkienn: tính đạo cụ nền và hiệu ứng vườn từ tiến độ và ba việc trong ngày
def garden_props(
    scene: Scene, story_key: StoryKey, mature_tree_count: int, goals: HabitGoals | None = None,
) -> GardenProps:
    return GardenProps(
        has_yard=scene != "window" or mature_tree_count > 0,
        has_bench=scene == "bench",
        has_butterfly=story_key == "first_butterfly" or bool(goals and goals.workout.done),
        has_breeze=bool(goals and goals.workout.done),
        has_sunshine=bool(goals and goals.meals.done),
        has_dew=bool(goals and goals.water.done),
    )


# nnkienn: phân loại lời nhắn tổng kết vườn theo tuần ngay trên backend
def weekly_garden_message_key(
    completed_workouts: int, watered_days: int, activity_minutes: int, confirmed_meals: int,
) -> GardenMessageKey:
    if completed_workouts > 0 and watered_days > 0:
        return "week_together"
    if completed_workouts > 0:
        return "week_trained"
    if watered_days > 0:
        return "week_watered"
    if activity_minutes > 0:
        return "week_moved"
    if confirmed_meals > 0:
        return "week_meals"
    return "week_start"


# nnkienn: cây thói quen — số, trạng thái, đạo cụ và số việc còn thiếu do backend tính sẵn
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
    is_quiet: bool = False
    stage_progress: float = 0.0
    next_task: GardenTaskKey | None = None
    is_harvest_next: bool = False
    is_fruit_stage: bool = False
    show_welcome_back: bool = False
    show_first_leaves_reply: bool = False
    stage_grew: bool = False
    props: GardenProps = field(default_factory=GardenProps)
    stage_order: tuple[TreeStage, ...] = STAGE_ORDER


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
        GoalCount(
            water_ml >= WATER_TRACKING_GOAL_ML, water_ml, WATER_TRACKING_GOAL_ML,
            max(0, WATER_TRACKING_GOAL_ML - water_ml),
            min(1.0, water_ml / WATER_TRACKING_GOAL_ML) if WATER_TRACKING_GOAL_ML > 0 else 0.0,
        ),
        GoalCount(
            confirmed_meals >= MEAL_GOAL, confirmed_meals, MEAL_GOAL,
            max(0, MEAL_GOAL - confirmed_meals),
            min(1.0, confirmed_meals / MEAL_GOAL) if MEAL_GOAL > 0 else 0.0,
        ),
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
    props: GardenProps = field(default_factory=GardenProps)


# nnkienn: thu hoạch xong gieo ngay hạt mới, lặp ba chương cuối từ cây thứ ba
def garden_progress(watered_days: int) -> GardenProgress:
    mature, age = divmod(watered_days, CYCLE)
    index = max(i for i, (_, days) in enumerate(STAGE_DAYS) if age >= days)
    chapter = watered_days if watered_days < 28 else 28 + (watered_days - 28) % CYCLE
    _, key, speaker, scene = next(story for story in reversed(STORIES) if chapter >= story[0])
    return GardenProgress(mature, age, index, key, speaker, scene, garden_props(scene, key, mature))


# nnkienn: đón người quay lại sau ngày bỏ lỡ, giữ nguyên tiến độ tích lũy
def habit_tree(
    today: date, watered_days: int, last_watered: date | None, goals: HabitGoals,
    *, stage_grew: bool = False,
) -> HabitTree:
    progress = garden_progress(watered_days)
    index = progress.stage_index
    stage = STAGE_DAYS[index][0]
    upcoming, threshold = STAGE_DAYS[(index + 1) % len(STAGE_DAYS)]
    watered_today = last_watered == today
    returning = last_watered is not None and last_watered < today - timedelta(days=1)
    is_quiet = goals.workout.state in ("screening", "stopped")
    return HabitTree(
        day=today, watered_days=watered_days, stage=stage, stage_index=index,
        next_stage=upcoming, waterings_to_next=(threshold or CYCLE) - progress.cycle_waterings,
        cycle_number=progress.mature_tree_count + 1, cycle_waterings=progress.cycle_waterings,
        mature_tree_count=progress.mature_tree_count, story_key=progress.story_key,
        speaker=progress.speaker, scene=progress.scene,
        returning=returning,
        watered_today=watered_today, can_water=goals.left == 0 and not watered_today,
        mood="happy" if watered_today else "waiting", goals=goals, goals_left=goals.left,
        is_quiet=is_quiet,
        stage_progress=min(1.0, index / max(1, len(STAGE_DAYS) - 1)),
        next_task=goals.next_task,
        is_harvest_next=upcoming == "seed",
        is_fruit_stage=stage == "fruit",
        show_welcome_back=returning,
        show_first_leaves_reply=progress.story_key == "first_leaves",
        stage_grew=stage_grew,
        props=garden_props(progress.scene, progress.story_key, progress.mature_tree_count, goals),
    )
