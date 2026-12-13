from datetime import date, timedelta
from typing import get_args

import pytest

from app.domain.habit_tree import StoryKey, habit_goals, habit_tree

TODAY = date(2026, 3, 2)
DONE = habit_goals(2000, 1, True, "complete", None)


# nnkienn: tách nghỉ và an toàn khỏi báo cáo số buổi tập
@pytest.mark.parametrize(("status", "reason", "state"), [
    ("complete", None, "complete"), ("rest_day", None, "rest_day"),
    ("skipped", None, "skipped"), ("stopped", "urgent", "stopped"),
    ("stopped", "pain", "stopped"), ("stopped", "screening", "screening"),
    ("no_plan", None, "pending"), ("no_exercises", None, "pending"),
    ("ended", None, "pending"), ("ready", None, "pending"),
])
def test_goals_count_activity_and_safety_stop(status, reason, state):
    goals = habit_goals(2000, 1, False, status, reason)
    assert goals.workout.state == state
    assert goals.left == int(state == "pending")
    short = habit_goals(1750, 0, True, status, reason)
    assert (short.left, short.water.remaining, short.meals.remaining) == (2, 250, 1)


# nnkienn: kiểm tra đúng chương, người nói và cảnh cho cả hai cây đầu tiên
def test_story():
    days = [0, 1, 3, 5, 7, 10, 14, 18, 21, 28, 35, 42]
    trees = [habit_tree(TODAY, day, None, DONE) for day in days]
    assert tuple(tree.story_key for tree in trees) == get_args(StoryKey)
    assert [tree.watered_days for tree in trees if tree.speaker == "tree"] == [1, 5, 14, 35]
    assert {tree.scene for tree in trees} == {"window", "yard", "garden", "bench"}


# nnkienn: đủ 21 lần thì giữ cây cũ và gieo cây mới, các vòng sau vẫn còn mốc
@pytest.mark.parametrize(("days", "cycle", "age", "stage", "key", "remaining"), [
    (20, 1, 20, "fruit", "green_apple", 1),
    (21, 2, 0, "seed", "first_harvest", 1),
    (22, 2, 1, "sprout", "first_harvest", 2),
    (42, 3, 0, "seed", "next_harvest", 1),
    (43, 3, 1, "sprout", "next_harvest", 2),
    (49, 3, 7, "tree", "wider_yard", 7),
    (56, 3, 14, "blossom", "garden_bench", 4),
    (63, 4, 0, "seed", "next_harvest", 1),
])
def test_cycle(days, cycle, age, stage, key, remaining):
    tree = habit_tree(TODAY, days, TODAY, DONE)
    assert (tree.watered_days, tree.cycle_number, tree.cycle_waterings) == (days, cycle, age)
    assert (tree.mature_tree_count, tree.stage, tree.story_key) == (cycle - 1, stage, key)
    assert tree.waterings_to_next == remaining
    assert tree.mood == "happy" and not tree.can_water and not tree.returning


# nnkienn: vắng một ngày trọn vẹn mới chào lại, không mất mốc đã đạt
def test_stage_and_mood():
    seed = habit_tree(TODAY, 0, None, DONE)
    assert (seed.stage, seed.next_stage, seed.waterings_to_next) == ("seed", "sprout", 1)
    assert seed.can_water and not seed.returning
    yesterday = habit_tree(TODAY, 5, TODAY - timedelta(days=1), DONE)
    assert yesterday.stage == "sapling" and not yesterday.returning
    missed = habit_tree(TODAY, 8, date(2026, 2, 27), habit_goals(0, 0, False, "ready", None))
    assert (missed.stage, missed.mood, missed.can_water) == ("tree", "waiting", False)
    assert missed.goals_left == 3 and missed.returning
