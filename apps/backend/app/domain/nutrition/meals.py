from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.errors import InvalidMeal
from app.domain.numbers import round_half_up

MealUnit = Literal["g", "ml", "serving"]
# nnkienn: nguồn số dinh dưỡng của từng món, giao diện chỉ hiển thị theo giá trị này
NutritionSource = Literal["dish_catalog", "usda", "barcode", "ai_estimate", "manual"]
MealType = Literal["breakfast", "lunch", "dinner", "snack"]
MEAL_TYPE_ORDER: tuple[MealType, ...] = ("breakfast", "lunch", "dinner", "snack")
DayNutritionStatus = Literal[
    "unlogged", "within_target", "outside_target", "possibly_underlogged", "unsafe_goal",
]


# nnkienn: tách giá trị chưa biết khỏi lượng dinh dưỡng bằng 0
@dataclass(frozen=True)
class MealMacros:
    protein_g: float | None = None
    fat_g: float | None = None
    carb_g: float | None = None


# nnkienn: độ phân tán của ba lần đo và khoảng khi độ tin thấp
@dataclass(frozen=True)
class EstimateError:
    percent: float
    low_confidence: bool
    min_kcal: int | None
    max_kcal: int | None


# nnkienn: giá trị dinh dưỡng theo đơn vị ghi trên nhãn, kèm nguồn nếu tra mã
@dataclass(frozen=True)
class FoodLabel:
    name: str
    kcal: float
    reference_amount: float
    unit: MealUnit
    serving_description: str | None = None
    barcode: str | None = None
    source_url: str | None = None
    macros: MealMacros = MealMacros()
    nutrition_source: NutritionSource | None = None
    estimate_error: EstimateError | None = None
    recipe_id: UUID | None = None


# nnkienn: khẩu phần theo cách người dùng nói (1 chén cơm) để nhớ gram riêng của hồ sơ
@dataclass(frozen=True)
class MealPortion:
    food_id: str
    quantity: float
    unit: str


# nnkienn: bản chụp món và khẩu phần đã được tính ở backend
@dataclass(frozen=True)
class MealItem:
    food: FoodLabel
    amount: float
    calories: int
    macros: MealMacros = MealMacros()
    portion: MealPortion | None = None
    standard_amount: float | None = None
    estimate_id: UUID | None = None
    estimate_error: EstimateError | None = None


# nnkienn: bản nháp chỉ được tính vào nhật ký sau khi xác nhận
@dataclass(frozen=True)
class Meal:
    id: UUID
    day: date
    created_at: datetime
    items: tuple[MealItem, ...]
    calories: int
    confirmed_at: datetime | None = None
    macros: MealMacros = MealMacros()
    meal_type: MealType | None = None
    photo_first_changed: bool | None = None
    is_favorite: bool = False
    can_save_as_recipe: bool = False
    confirmed_unusual: bool = False

    def __post_init__(self) -> None:
        object.__setattr__(self, "can_save_as_recipe", len(self.items) >= 2)


# nnkienn: chỉ công bố tên món chuẩn hóa và số đếm cho quản trị
@dataclass(frozen=True)
class MissingDish:
    name: str
    profile_count: int
    count_7d: int
    count_30d: int


# nnkienn: tổng calo theo loại bữa trên cả ngày, None là bản ghi cũ chưa phân loại
@dataclass(frozen=True)
class MealGroup:
    meal_type: MealType | None
    calories: int
    count: int


# nnkienn: khung bữa đã xếp thứ tự sẵn kèm danh sách bữa thuộc khung đó
@dataclass(frozen=True)
class MealSlot:
    meal_type: MealType | None
    calories: int
    count: int
    meals: tuple[Meal, ...]


# nnkienn: tỷ lệ thanh tiến độ từng macro (0..1) do backend tính sẵn
@dataclass(frozen=True)
class MacroProgress:
    protein_g: float = 0.0
    fat_g: float = 0.0
    carb_g: float = 0.0


# nnkienn: gom danh sách bữa theo đúng thứ tự khung bữa chuẩn + nhóm chưa phân loại nếu có
def build_meal_slots(
    groups: tuple[MealGroup, ...], meals: tuple[Meal, ...],
) -> tuple[MealSlot, ...]:
    group_map = {group.meal_type: group for group in groups}
    by_type: dict[MealType | None, list[Meal]] = {}
    for meal in meals:
        by_type.setdefault(meal.meal_type, []).append(meal)
    order: list[MealType | None] = list(MEAL_TYPE_ORDER)
    if None in group_map or None in by_type:
        order.append(None)
    return tuple(
        MealSlot(
            slot_type,
            group_map[slot_type].calories if slot_type in group_map else 0,
            group_map[slot_type].count
            if slot_type in group_map
            else len(by_type.get(slot_type, ())),
            tuple(by_type.get(slot_type, ())),
        )
        for slot_type in order
    )


# nnkienn: tính tỷ lệ thanh macro theo mục tiêu hoặc tỷ trọng tổng gram khi không có mục tiêu
def compute_macro_progress(
    consumed: MealMacros, targets: MealMacros | None = None,
) -> MacroProgress:
    protein = max(0.0, consumed.protein_g or 0.0)
    fat = max(0.0, consumed.fat_g or 0.0)
    carb = max(0.0, consumed.carb_g or 0.0)
    total = protein + fat + carb

    def ratio(value: float, goal: float | None) -> float:
        if goal is not None and goal > 0:
            return min(1.0, value / goal)
        return min(1.0, value / total) if total > 0 else 0.0

    return MacroProgress(
        protein_g=ratio(protein, targets.protein_g if targets else None),
        fat_g=ratio(fat, targets.fat_g if targets else None),
        carb_g=ratio(carb, targets.carb_g if targets else None),
    )


# nnkienn: tổng ngày độc lập với số dòng được trả về
@dataclass(frozen=True)
class DailyMeals:
    day: date
    calorie_target: int
    consumed_calories: int
    remaining_calories: int
    total: int
    meals: tuple[Meal, ...]
    macro_targets: MealMacros
    consumed_macros: MealMacros
    remaining_macros: MealMacros
    groups: tuple[MealGroup, ...]
    expended_calories: int
    has_workout: bool
    protein_shortfall_g: float | None
    calorie_progress: float = 0.0
    is_over_target: bool = False
    has_calorie_goal: bool = True
    goal_paused: bool = False
    show_protein_shortfall: bool = False
    macro_progress: MacroProgress = MacroProgress()
    meal_slots: tuple[MealSlot, ...] = ()
    nutrition_status: DayNutritionStatus | None = None

    def __post_init__(self) -> None:
        has_goal = self.calorie_target > 0
        object.__setattr__(self, "has_calorie_goal", has_goal)
        object.__setattr__(
            self, "calorie_progress",
            min(1.0, max(0.0, self.consumed_calories / self.calorie_target)) if has_goal else 0.0,
        )
        object.__setattr__(self, "is_over_target", self.remaining_calories < 0)
        object.__setattr__(
            self, "show_protein_shortfall",
            self.has_workout and self.protein_shortfall_g is not None,
        )
        if self.macro_progress == MacroProgress():
            object.__setattr__(
                self, "macro_progress",
                compute_macro_progress(self.consumed_macros, self.macro_targets),
            )
        if not self.meal_slots:
            object.__setattr__(self, "meal_slots", build_meal_slots(self.groups, self.meals))


# nnkienn: lịch sử chỉ trả lượng thực tế đã ghi ở ngày được chọn
@dataclass(frozen=True)
class MealHistoryDay:
    day: date
    consumed_calories: int
    total: int
    meals: tuple[Meal, ...]
    consumed_macros: MealMacros
    groups: tuple[MealGroup, ...]
    goal_paused: bool = False
    macro_progress: MacroProgress = MacroProgress()
    meal_slots: tuple[MealSlot, ...] = ()
    nutrition_status: DayNutritionStatus | None = None

    def __post_init__(self) -> None:
        if self.macro_progress == MacroProgress():
            object.__setattr__(self, "macro_progress", compute_macro_progress(self.consumed_macros))
        if not self.meal_slots:
            object.__setattr__(self, "meal_slots", build_meal_slots(self.groups, self.meals))


# nnkienn: trả nhật ký thực tế mà không phát hành chỉ tiêu không an toàn
@dataclass(frozen=True)
class MealsWithoutTarget(MealHistoryDay):
    target_status: Literal["unsafe_goal"] = "unsafe_goal"

    def __post_init__(self) -> None:
        super().__post_init__()
        object.__setattr__(self, "goal_paused", True)


# nnkienn: số còn lại giữ nguyên dấu và thiếu dữ liệu khi tổng nạp chưa đủ
def remaining_macro(target: int, consumed: float | None) -> float | None:
    return round_half_up(target - Decimal(str(consumed)), 2) if consumed is not None else None


# nnkienn: kiểm giới hạn cột nhật ký trước khi lưu cả bữa có công thức lồng nhau
def total_meal_calories(items: tuple[MealItem, ...]) -> int:
    calories = sum(item.calories for item in items)
    if calories > 2_147_483_647:
        raise InvalidMeal("Tổng lượng ăn quá lớn. Bạn kiểm tra lại số phần nhé.")
    return calories


# nnkienn: chỉ trả tổng khi mọi phần đều có số liệu cho chất dinh dưỡng đó
def sum_macros(values: Iterable[MealMacros]) -> MealMacros:
    macros = tuple(values)

    # nnkienn: cộng chính xác đến hai chữ số thập phân
    def total(values: Iterable[float | None]) -> float | None:
        parts = tuple(values)
        if any(value is None for value in parts):
            return None
        return round_half_up(sum(Decimal(str(value)) for value in parts), 2)

    return MealMacros(
        total(item.protein_g for item in macros),
        total(item.fat_g for item in macros),
        total(item.carb_g for item in macros),
    )


# nnkienn: tính khẩu phần từ cùng một công thức cho món nhập tay và món tra mã
def meal_item(
    label: FoodLabel, amount: float, portion: MealPortion | None = None, *,
    standard_amount: float | None = None, estimate_id: UUID | None = None,
) -> MealItem:
    factor = Decimal(str(amount)) / Decimal(str(label.reference_amount))
    calories = int(round_half_up(Decimal(str(label.kcal)) * factor))

    # nnkienn: nhân đúng đơn vị tham chiếu và giữ nguyên giá trị thiếu
    def scaled(grams: float | None) -> float | None:
        return round_half_up(Decimal(str(grams)) * factor, 2) if grams is not None else None

    error = label.estimate_error
    scaled_error = EstimateError(
        error.percent, error.low_confidence,
        int(round_half_up(error.min_kcal * factor)) if error.min_kcal is not None else None,
        int(round_half_up(error.max_kcal * factor)) if error.max_kcal is not None else None,
    ) if error else None
    return MealItem(label, amount, calories, MealMacros(
        scaled(label.macros.protein_g), scaled(label.macros.fat_g), scaled(label.macros.carb_g),
    ), portion, standard_amount, estimate_id, scaled_error)


# nnkienn: tín hiệu cần người dùng xác nhận lại số lượng hay calo
@dataclass(frozen=True)
class MealWarning:
    code: Literal["portion_out_of_range", "item_over_2000", "day_over_5000"]
    item_index: int | None
    value: float
    minimum: float | None = None
    maximum: float | None = None
    direction: Literal["low", "high"] = "high"


# nnkienn: kiểm khẩu phần và calo từ mọi nguồn theo cùng phép tính
def meal_warnings(items: tuple[MealItem, ...], prior_calories: int) -> tuple[MealWarning, ...]:
    result = []
    for index, item in enumerate(items):
        standard = item.standard_amount or item.food.reference_amount
        quantity = Decimal(str(item.amount)) / Decimal(str(standard))
        if not Decimal("0.25") <= quantity <= 4:
            val = float(round_half_up(quantity, 3))
            result.append(MealWarning(
                "portion_out_of_range", index, val, 0.25, 4,
                direction="low" if val < 0.25 else "high",
            ))
        if item.calories > 2000:
            result.append(
                MealWarning("item_over_2000", index, item.calories, maximum=2000, direction="high")
            )
    total = prior_calories + sum(item.calories for item in items)
    if total > 5000:
        result.append(
            MealWarning("day_over_5000", None, total, maximum=5000, direction="high")
        )
    return tuple(result)


# nnkienn: giữ mã dưới dạng chuỗi và xác thực chữ số kiểm tra GS1
def normalize_barcode(code: str, *, upc_e: bool = False) -> str:
    if len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
        raise ValueError("Mã vạch phải là GTIN gồm 8, 12, 13 hoặc 14 chữ số.")
    # UPC-E dùng số kiểm tra của UPC-A sau khi khôi phục các số 0.
    if upc_e:
        if len(code) != 8 or code[0] not in "01":
            raise ValueError("Mã UPC-E cần 8 chữ số và bắt đầu bằng 0 hoặc 1.")
        last = code[6]
        if last in "012":
            code = code[:3] + last + "0000" + code[3:6] + code[7]
        elif last == "3":
            code = code[:4] + "00000" + code[4:6] + code[7]
        elif last == "4":
            code = code[:5] + "00000" + code[5] + code[7]
        else:
            code = code[:6] + "0000" + code[6:]
    checksum = sum(int(digit) * (3 if index % 2 == 0 else 1)
                   for index, digit in enumerate(reversed(code[:-1])))
    if (checksum + int(code[-1])) % 10:
        raise ValueError("Mã vạch không đúng chữ số kiểm tra.")
    return code.zfill(13) if len(code) == 12 else code
