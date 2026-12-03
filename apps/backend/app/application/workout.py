from dataclasses import replace
from typing import Literal

from app.domain.catalog import CatalogExercise
from app.domain.exercises import Joint, Slot, TrainingConstraints, select_exercises
from app.domain.health import HealthProfile
from app.domain.workout import Workout, WorkoutExercise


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
    sets = workout.previous_sets
    swapped = False
    skipped = False
    for index, item in enumerate(workout.items):
        if index not in must_replace:
            kept.append(item)
            continue
        sets += item.sets_completed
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
        pain_exercise_ids=reports, painful_joints=reported_joints,
        swapped=swapped, skipped=skipped,
    )
