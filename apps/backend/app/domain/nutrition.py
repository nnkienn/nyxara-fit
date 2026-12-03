from dataclasses import dataclass
from typing import Literal

Sex = Literal["male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active"]
Goal = Literal["lose_fat", "gain_muscle", "maintain", "stay_healthy"]


# nnkienn: đầu vào tính mục tiêu dinh dưỡng
@dataclass(frozen=True)
class BodyProfile:
    sex: Sex
    age: int
    height_cm: float
    weight_kg: float
    activity_level: ActivityLevel
    goal: Goal


# nnkienn: chỉ số và mục tiêu dinh dưỡng hằng ngày
@dataclass(frozen=True)
class Targets:
    bmi: float
    bmr: int
    tdee: int
    calories: int
    protein_g: int
    fat_g: int
    carb_g: int
    floor_applied: bool


# nnkienn: phần tính dinh dưỡng dành cho người dùng tự gõ (§4.1)
def calc_targets(profile: BodyProfile) -> Targets:
    raise NotImplementedError
