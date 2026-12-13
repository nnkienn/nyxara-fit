from app.config import FIXTURE_DIRECTORY
from app.domain.training.exercises import (
    Exercise,
    Slot,
    SlotResult,
    TrainingConstraints,
    select_exercises,
)
from app.infrastructure.adapters.exercises.catalog import load_catalog

NAM = TrainingConstraints("gym", frozenset({"dumbbell"}), 2, frozenset({"knee"}), "ok")
HOA = TrainingConstraints(
    "home", frozenset(), 3, frozenset({"knee"}), "caution", frozenset({"skip"})
)


# nnkienn: loại bài tải cao lên gối và ưu tiên đúng mức tập
def test_gym_with_knee_pain():
    slot = Slot("squat")
    high = Exercise("high", "Ngồi xổm", "squat", frozenset(), 2, {"knee": 2}, {"gym"})
    low = Exercise("low", "Ngồi ghế", "squat", frozenset(), 1, {}, {"gym"})
    moderate = Exercise("moderate", "Đứng lên", "squat", {"dumbbell"}, 2, {"knee": 1}, {"gym"})
    assert select_exercises([high, low, moderate], NAM, [slot]) == [
        SlotResult(slot, (moderate, low))
    ]


# nnkienn: kiểm tra toàn bộ điều kiện bài nhẹ tại nhà
def test_caution_at_home():
    slot = Slot("balance")
    options = [
        Exercise("ok", "Đứng một chân", "balance", frozenset(), 1, {"back": 1}, {"home"}),
        Exercise("skip", "Đổi chân", "balance", frozenset(), 1, {}, {"home"}),
        Exercise("hard", "Đứng trên đệm", "balance", frozenset(), 2, {}, {"home"}),
        Exercise("pain", "Bước lên bục", "balance", frozenset(), 1, {"knee": 1}, {"home"}),
        Exercise("load", "Đứng nhón gót", "balance", frozenset(), 1, {"back": 2}, {"home"}),
        Exercise("weight", "Đứng với tạ", "balance", {"dumbbell"}, 1, {}, {"home"}),
        Exercise("gym", "Thăng bằng máy", "balance", frozenset(), 1, {}, {"gym"}),
    ]
    assert select_exercises(options, HOA, [slot]) == [SlotResult(slot, (options[0],))]


# nnkienn: giới hạn ba bài, xếp hạng ổn định và tránh trùng giữa các ô
def test_repeated_slot_does_not_repeat_candidates():
    slot = Slot("push")
    exercises = {
        name: Exercise(name, name, "push", frozenset(), 2, {"back": load}, {"gym"})
        for name, load in [("d", 1), ("c", 0), ("b", 0), ("a", 0)]
    }
    assert select_exercises(list(exercises.values()), NAM, [slot, slot]) == [
        SlotResult(slot, (exercises["a"], exercises["b"], exercises["c"])),
        SlotResult(slot, (exercises["d"],)),
    ]


# nnkienn: trả đủ vị trí dù kho bài rỗng
def test_empty_library():
    slots = [Slot("push"), Slot("pull")]
    assert select_exercises([], NAM, slots) == [SlotResult(slot, ()) for slot in slots]


# nnkienn: giữ đơn vị sau khi lọc và không tự đổi bài động thành bài giữ
def test_timed_candidates():
    catalog = [row for row in load_catalog(FIXTURE_DIRECTORY / "exercises.json")
               if row.exercise.id in {"forearm-plank", "bird-dog", "easy-walk"}]
    constraints = TrainingConstraints("home", frozenset({"mat", "chair"}), 3, frozenset(), "ok")
    core, cardio = select_exercises(catalog, constraints, [Slot("core"), Slot("cardio")])
    assert core.initial_load("forearm-plank").hold_seconds == 10
    assert cardio.initial_load("easy-walk").sets == 2
    assert core.initial_load("bird-dog") is None
    assert core.initial_load("easy-walk") is None
