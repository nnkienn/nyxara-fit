from collections import defaultdict

from app.application.training.exercise_retrieval import Passage
from app.domain.training.catalog import CatalogExercise


# nnkienn: nối bài tập với nhóm chuyển động và dụng cụ từ danh mục đã duyệt
def related_passages(
    catalog: list[CatalogExercise], passages: tuple[Passage, ...], seeds: list[Passage]
) -> list[Passage]:
    by_exercise: dict[str, set[tuple[str, str]]] = {}
    exercises_by_fact: dict[tuple[str, str], list[str]] = defaultdict(list)
    for entry in catalog:
        exercise = entry.exercise
        facts = {("pattern", exercise.pattern)} | {("gear", item) for item in exercise.equipment}
        by_exercise[exercise.id] = facts
        for fact in facts:
            exercises_by_fact[fact].append(exercise.id)

    seed_ids = {seed.exercise_id for seed in seeds}
    scores: dict[str, int] = defaultdict(int)
    for seed_id in seed_ids:
        for fact in by_exercise.get(seed_id, ()):
            for neighbor in exercises_by_fact[fact]:
                if neighbor not in seed_ids:
                    scores[neighbor] += 2 if fact[0] == "pattern" else 1
    related = set(sorted(scores, key=lambda key: (-scores[key], key))[:5])
    return sorted(
        (p for p in passages if p.exercise_id in related),
        key=lambda p: (-scores[p.exercise_id], p.section != "steps", p.id),
    )
