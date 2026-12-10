from dataclasses import dataclass, replace
from decimal import Decimal
from math import ceil
from typing import Literal

from app.domain.errors import InvalidProfile, UnsafeGoal
from app.domain.numbers import round_half_up

Sex = Literal["male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active"]
Goal = Literal["lose_fat", "gain_muscle", "maintain", "stay_healthy"]

ACTIVITY_FACTORS = {
    "sedentary": Decimal("1.2"),
    "light": Decimal("1.375"),
    "moderate": Decimal("1.55"),
    "active": Decimal("1.725"),
}
CALORIE_FACTORS = {"lose_fat": Decimal("0.80"), "gain_muscle": Decimal("1.10")}
PROTEIN_FACTORS = {
    "lose_fat": Decimal("1.8"),
    "gain_muscle": Decimal("1.8"),
    "maintain": Decimal("1.4"),
    "stay_healthy": Decimal("1.2"),
}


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


# nnkienn: dùng cùng BMR chính xác khi tính mục tiêu và sàn chỉnh calo
def basal_metabolic_rate(profile: BodyProfile) -> Decimal:
    return (10 * Decimal(str(profile.weight_kg)) + Decimal("6.25")
            * Decimal(str(profile.height_cm)) - 5 * profile.age
            + (5 if profile.sex == "male" else -161))


# nnkienn: áp cùng sàn an toàn cho khởi tạo và điều chỉnh theo nhật ký
def calorie_floor(profile: BodyProfile, bmr: Decimal) -> Decimal:
    return max(bmr, Decimal(1500 if profile.sex == "male" else 1200))


# nnkienn: chia chất béo và tinh bột từ chỉ tiêu đạm và calo do domain tính
def calorie_macros(protein: int, calories: int) -> tuple[int, int]:
    fat = int(round_half_up(calories * Decimal("0.25") / 9))
    carbs = int(round_half_up(Decimal(calories - protein * 4 - fat * 9) / 4))
    return fat, carbs


# nnkienn: cập nhật macro theo cùng công thức khi có mục tiêu mới từ nhật ký cân
def with_calories(targets: Targets, calories: int) -> Targets:
    fat, carbs = calorie_macros(targets.protein_g, calories)
    return replace(targets, calories=calories, fat_g=fat, carb_g=carbs)


# nnkienn: tính chỉ số và mục tiêu dinh dưỡng theo sàn an toàn (§4.1)
def calc_targets(profile: BodyProfile) -> Targets:
    if not (
        profile.age >= 18 and 120 <= profile.height_cm <= 220 and 30 <= profile.weight_kg <= 250
    ):
        raise InvalidProfile("Cần đủ 18 tuổi, cao 120–220 cm và nặng 30–250 kg.")

    weight = Decimal(str(profile.weight_kg))
    height = Decimal(str(profile.height_cm))
    bmi = round_half_up(weight / (height / 100) ** 2, 1)
    if profile.goal == "lose_fat" and bmi < 18.5:
        raise UnsafeGoal("BMI dưới 18,5. Hãy chọn mục tiêu khác thay cho giảm mỡ.")

    bmr = basal_metabolic_rate(profile)
    tdee = bmr * ACTIVITY_FACTORS[profile.activity_level]
    desired = tdee * CALORIE_FACTORS.get(profile.goal, Decimal(1))
    floor = calorie_floor(profile, bmr)
    calories = int(round_half_up(max(desired, floor) / 10)) * 10
    floor_applied = desired < floor or calories < floor
    if calories < floor:
        calories = ceil(floor / 10) * 10

    protein = int(round_half_up(weight * PROTEIN_FACTORS[profile.goal]))
    fat, carbs = calorie_macros(protein, calories)
    return Targets(
        bmi=float(bmi),
        bmr=int(round_half_up(bmr)),
        tdee=int(round_half_up(tdee)),
        calories=calories,
        protein_g=protein,
        fat_g=fat,
        carb_g=carbs,
        floor_applied=floor_applied,
    )
