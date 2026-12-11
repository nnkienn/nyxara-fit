from datetime import date

from app.domain.habit_tree import habit_goals, habit_tree

TODAY = date(2026, 3, 2)
DONE = habit_goals(2000, 1, "complete")


# nnkienn: cây thói quen — ngày nghỉ và buổi dừng vì đau vẫn đạt, chỉ thưởng việc ghi bữa
def test_goals_count_rest_and_safety_stop():
    assert DONE.left == 0
    assert habit_goals(2000, 1, "rest_day").left == 0
    assert habit_goals(2000, 1, "stopped").workout.state == "stopped"
    assert habit_goals(2000, 1, "ready").left == 1
    short = habit_goals(1750, 0, "complete")
    assert (short.left, short.water.remaining, short.meals.remaining) == (2, 250, 1)


# nnkienn: cây thói quen — mốc cộng dồn, không tụt; lỡ ngày thì khóc nhưng giữ độ lớn
def test_stage_and_mood():
    seed = habit_tree(TODAY, 0, None, DONE)
    assert (seed.stage, seed.next_stage, seed.waterings_to_next) == ("seed", "sprout", 1)
    assert (seed.mood, seed.can_water) == ("waiting", True)
    sapling = habit_tree(TODAY, 5, date(2026, 3, 1), DONE)
    assert (sapling.stage, sapling.next_stage, sapling.waterings_to_next) == ("sapling", "tree", 2)
    fruit = habit_tree(TODAY, 30, TODAY, DONE)
    assert (fruit.stage, fruit.next_stage, fruit.waterings_to_next) == ("fruit", None, None)
    assert (fruit.mood, fruit.can_water) == ("happy", False)
    missed = habit_tree(TODAY, 8, date(2026, 2, 27), habit_goals(0, 0, "ready"))
    assert (missed.stage, missed.mood, missed.can_water) == ("tree", "crying", False)
    assert missed.goals_left == 3
