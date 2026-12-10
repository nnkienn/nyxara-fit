from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.numbers import round_half_up

MealUnit = Literal["g", "ml", "serving"]
MealType = Literal["breakfast", "lunch", "dinner", "snack"]


# nnkienn: tách giá trị chưa biết khỏi lượng dinh dưỡng bằng 0
@dataclass(frozen=True)
class MealMacros:
    protein_g: float | None = None
    fat_g: float | None = None
    carb_g: float | None = None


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


# nnkienn: tổng calo theo loại bữa trên cả ngày, None là bản ghi cũ chưa phân loại
@dataclass(frozen=True)
class MealGroup:
    meal_type: MealType | None
    calories: int
    count: int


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


# nnkienn: lịch sử chỉ trả lượng thực tế đã ghi ở ngày được chọn
@dataclass(frozen=True)
class MealHistoryDay:
    day: date
    consumed_calories: int
    total: int
    meals: tuple[Meal, ...]
    consumed_macros: MealMacros
    groups: tuple[MealGroup, ...]


# nnkienn: số còn lại giữ nguyên dấu và thiếu dữ liệu khi tổng nạp chưa đủ
def remaining_macro(target: int, consumed: float | None) -> float | None:
    return round_half_up(target - Decimal(str(consumed)), 2) if consumed is not None else None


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
def meal_item(label: FoodLabel, amount: float, portion: MealPortion | None = None) -> MealItem:
    factor = Decimal(str(amount)) / Decimal(str(label.reference_amount))
    calories = int(round_half_up(Decimal(str(label.kcal)) * factor))

    # nnkienn: nhân đúng đơn vị tham chiếu và giữ nguyên giá trị thiếu
    def scaled(grams: float | None) -> float | None:
        return round_half_up(Decimal(str(grams)) * factor, 2) if grams is not None else None

    return MealItem(label, amount, calories, MealMacros(
        scaled(label.macros.protein_g), scaled(label.macros.fat_g), scaled(label.macros.carb_g),
    ), portion)


# nnkienn: giữ mã dưới dạng chuỗi và xác thực chữ số kiểm tra GS1
def normalize_barcode(code: str) -> str:
    if len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
        raise ValueError("Mã vạch phải là GTIN gồm 8, 12, 13 hoặc 14 chữ số.")
    checksum = sum(int(digit) * (3 if index % 2 == 0 else 1)
                   for index, digit in enumerate(reversed(code[:-1])))
    if (checksum + int(code[-1])) % 10:
        raise ValueError("Mã vạch không đúng chữ số kiểm tra.")
    return code.zfill(13) if len(code) == 12 else code
