from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.numbers import round_half_up

MealUnit = Literal["g", "ml", "serving"]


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


# nnkienn: bản chụp món và khẩu phần đã được tính ở backend
@dataclass(frozen=True)
class MealItem:
    food: FoodLabel
    amount: float
    calories: int


# nnkienn: bản nháp chỉ được tính vào nhật ký sau khi xác nhận
@dataclass(frozen=True)
class Meal:
    id: UUID
    day: date
    created_at: datetime
    items: tuple[MealItem, ...]
    calories: int
    confirmed_at: datetime | None = None


# nnkienn: tổng ngày độc lập với số dòng được trả về
@dataclass(frozen=True)
class DailyMeals:
    day: date
    calorie_target: int
    consumed_calories: int
    remaining_calories: int
    total: int
    meals: tuple[Meal, ...]


# nnkienn: lịch sử chỉ trả lượng thực tế đã ghi ở ngày được chọn
@dataclass(frozen=True)
class MealHistoryDay:
    day: date
    consumed_calories: int
    total: int
    meals: tuple[Meal, ...]


# nnkienn: tính khẩu phần từ cùng một công thức cho món nhập tay và món tra mã
def meal_item(label: FoodLabel, amount: float) -> MealItem:
    calculated = Decimal(str(label.kcal)) * Decimal(str(amount))
    calories = int(round_half_up(calculated / Decimal(str(label.reference_amount))))
    return MealItem(label, amount, calories)


# nnkienn: giữ mã dưới dạng chuỗi và xác thực chữ số kiểm tra GS1
def normalize_barcode(code: str) -> str:
    if len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
        raise ValueError("Mã vạch phải là GTIN gồm 8, 12, 13 hoặc 14 chữ số.")
    checksum = sum(int(digit) * (3 if index % 2 == 0 else 1)
                   for index, digit in enumerate(reversed(code[:-1])))
    if (checksum + int(code[-1])) % 10:
        raise ValueError("Mã vạch không đúng chữ số kiểm tra.")
    return code.zfill(13) if len(code) == 12 else code
