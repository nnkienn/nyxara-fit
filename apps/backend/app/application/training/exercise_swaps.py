from dataclasses import dataclass, replace
from datetime import date
from typing import Literal

from app.domain.health.profile import HealthProfile
from app.domain.training.catalog import CatalogExercise
from app.domain.training.exercises import (
    Joint,
    Pattern,
    Slot,
    TrainingConstraints,
    select_exercises,
)
from app.domain.training.progression import LoadDecision, Prescription, SessionLog, next_load
from app.domain.training.workout import ExerciseAlternative, Workout, WorkoutExercise

CHANGE_EXPLANATION = "Bài thay thế cùng nhóm động tác, phù hợp hồ sơ và dụng cụ bạn đã chọn."


# nnkienn: lọc bài thay theo cùng luật lập lộ trình và tải thấp trên vùng vừa báo đau
def exercise_alternatives(
    health: HealthProfile, screening: Literal["ok", "caution"], catalog: list[CatalogExercise],
    pattern: Pattern, excluded: frozenset[str], recent_pain: frozenset[Joint] = frozenset(),
) -> tuple[ExerciseAlternative, ...]:
    library = [entry.exercise for entry in catalog if all(
        entry.exercise.joint_load.get(joint, 0) == 0 for joint in recent_pain
    )]
    constraints = TrainingConstraints(
        health.catalog_setting, health.equipment, health.level,
        health.painful_joints | recent_pain, screening, excluded,
    )
    result = select_exercises(library, constraints, (Slot(pattern),))[0]
    return tuple(ExerciseAlternative(
        item.id, item.name_vi, item.pattern, tuple(sorted(item.equipment)),
    ) for item in result.candidates)


# nnkienn: chuyển số hiệp đã ghi sang tổng giữ lại và giữ nguyên thời gian nghỉ
def swap_current_exercise(workout: Workout, choice: ExerciseAlternative) -> Workout:
    current = workout.items[workout.position]
    item = WorkoutExercise(choice.pattern, choice.exercise_id, choice.name_vi, CHANGE_EXPLANATION)
    items = workout.items[:workout.position] + (item,) + workout.items[workout.position + 1:]
    return replace(
        workout, items=items, previous_sets=workout.previous_sets + current.sets_completed,
        past_exercises=workout.past_exercises + (current,),
        swapped=True, skipped=False,
    )


# nnkienn: thay bài đau và rà các bài còn lại theo cùng quy tắc chọn bài
def replace_painful_exercises(
    workout: Workout,
    joint: Joint,
    health: HealthProfile,
    screening: Literal["ok", "caution"],
    catalog: list[CatalogExercise],
    historical: frozenset[str],
) -> Workout:
    current = workout.items[workout.position]
    reports = workout.pain_exercise_ids | {current.exercise_id}
    reported_joints = workout.painful_joints | {joint}
    library = [
        entry.exercise
        for entry in catalog
        if all(entry.exercise.joint_load.get(part, 0) == 0 for part in reported_joints)
    ]
    eligible_ids = {item.id for item in library}
    must_replace = {
        i for i, item in enumerate(workout.items)
        if i == workout.position
        or i > workout.position and item.exercise_id not in eligible_ids
    }
    excluded = historical | reports | {
        item.exercise_id for i, item in enumerate(workout.items) if i not in must_replace
    }
    kept = []
    past = list(workout.past_exercises)
    sets = workout.previous_sets
    swapped = False
    skipped = False
    for index, item in enumerate(workout.items):
        if index not in must_replace:
            kept.append(item)
            continue
        sets += item.sets_completed
        if item.sets_completed:
            past.append(item)
        constraints = TrainingConstraints(
            health.catalog_setting, health.equipment, health.level,
            health.painful_joints | reported_joints, screening, excluded,
        )
        matches = select_exercises(library, constraints, (Slot(item.pattern),))[0].candidates
        if matches:
            substitute = matches[0]
            kept.append(WorkoutExercise(
                substitute.pattern, substitute.id, substitute.name_vi,
                "Bài thay thế có mức tải thấp lên vùng vừa báo đau theo kho bài tập.",
            ))
            excluded |= {substitute.id}
        if index == workout.position:
            swapped = bool(matches)
            skipped = not matches
    return replace(
        workout, items=tuple(kept), previous_sets=sets, rest_started_at=None,
        past_exercises=tuple(past),
        pain_exercise_ids=reports, painful_joints=reported_joints,
        swapped=swapped, skipped=skipped,
    )


# nnkienn: mức cũ và quyết định tuần mới để hai giao diện cùng hiển thị
@dataclass(frozen=True)
class LoadChange:
    exercise_id: str
    name_vi: str
    previous_day: date
    previous: Prescription
    decision: LoadDecision


# nnkienn: lấy tối đa hai buổi đủ dữ liệu của từng bài để tính mức tập tuần kế tiếp
def training_progress(workouts: list[tuple[date, Workout]]) -> dict[str, LoadChange]:
    records: dict[str, list[SessionLog]] = {}
    previous: dict[str, tuple[str, Prescription]] = {}
    for day, workout in workouts:
        if workout.effort is None:
            continue
        for item in (*workout.past_exercises, *workout.items):
            if item.prescription is None or not item.sets or len(item.sets) != item.sets_completed:
                continue
            history = records.setdefault(item.exercise_id, [])
            if history and history[-1].day == day:
                continue
            history.append(SessionLog(
                day, item.sets, workout.effort, item.exercise_id in workout.pain_exercise_ids,
            ))
            del history[:-2]
            previous[item.exercise_id] = item.name_vi, item.prescription
    return {
        key: LoadChange(key, name, records[key][-1].day, dose, next_load(dose, records[key]))
        for key, (name, dose) in previous.items()
    }
