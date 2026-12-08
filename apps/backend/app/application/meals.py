import re
from asyncio import gather
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from app.application.authorization import authorize
from app.application.food_search import FoodSearch
from app.application.food_tracking_photos import MealPhotoNames, read_photo
from app.application.health_profile import effective_targets, require_health, tracking_day
from app.application.prompts.food_tracking import MEAL_PHOTO_V1
from app.domain.auth import Actor
from app.domain.errors import HealthConflict, InvalidMeal
from app.domain.meals import (
    DailyMeals,
    FoodLabel,
    Meal,
    MealHistoryDay,
    MealMacros,
    MealType,
    MealUnit,
    meal_item,
    sum_macros,
)
from app.domain.numbers import round_half_up
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import VisionClient
from app.domain.ports.meals import FoodCatalog, MealStore
from app.domain.text import terms


# nnkienn: khẩu phần nhập tay mang theo thông tin nhãn do người dùng nhập
@dataclass(frozen=True)
class ManualPortion:
    label: FoodLabel
    amount: float


# nnkienn: khẩu phần quét mã nhận lượng và đơn vị đã hiển thị
@dataclass(frozen=True)
class BarcodePortion:
    barcode: str
    unit: MealUnit
    amount: float


# nnkienn: món đã đối chiếu với mã nguồn dinh dưỡng của kho
@dataclass(frozen=True)
class CatalogPortion:
    food_id: str
    amount: float


# nnkienn: nhãn nguồn và tên gọi tiếng Việt đã được biên tập
@dataclass(frozen=True)
class CatalogFood:
    id: str
    label: FoodLabel
    aliases: tuple[str, ...]


# nnkienn: bản xem trước chỉ có calo khi khớp nguồn và có số gram rõ ràng
@dataclass(frozen=True)
class MealSuggestion:
    name: str
    food_id: str | None = None
    food: FoodLabel | None = None
    amount_g: float | None = None
    calories: int | None = None
    portion_text: str | None = None
    candidates: tuple[CatalogFood, ...] = ()
    macros: MealMacros | None = None


GRAMS = r"(?P<amount>[0-9]+(?:[.,][0-9]+)?)\s*(?:gram|gam|g)"
MEAL_SEPARATOR = re.compile(r"(?<!\d),|,(?!\d)|[;\n]|\s+và\s+", re.IGNORECASE)
COUNTED_PORTION = re.compile(
    r"(?P<portion>(?:\d+(?:[.,]\d+)?|nửa|một|hai|ba|bốn|năm)\s+"
    r"(?:bát|chén|tô|đĩa|dĩa|miếng|quả|trái|cái|phần|suất))\s+(?P<name>.+)",
    re.IGNORECASE,
)


# nnkienn: tên tiếng Việt được khớp chính xác sau khi chuẩn hóa dấu
def food_suggestion(
    name: str, foods: dict[str, CatalogFood], amount_g: float | None = None,
) -> MealSuggestion:
    key = terms(name)
    matches = [food for food in foods.values() if any(
        key == terms(alias) for alias in (food.label.name, *food.aliases)
    )]
    if len(matches) != 1:
        return MealSuggestion(name, amount_g=amount_g)
    food = matches[0]
    if amount_g is None:
        return MealSuggestion(name, food.id, food.label)
    item = meal_item(food.label, amount_g)
    return MealSuggestion(name, food.id, food.label, amount_g, item.calories, macros=item.macros)


# nnkienn: món chín ăn được ngay dùng cho gợi ý theo phần calo còn lại (docs/product/01 §3.2)
RESCUE_FOODS = (
    "uc-ga-nuong", "ca-ro-phi-nuong", "tom-nau-bang-nhiet-am", "thit-than-heo-nuong",
    "trung-luoc", "dau-phu", "sua-chua-hy-lap-khong-beo-nguyen-vi", "muc-nang-nau-bang-nhiet-am",
)


# nnkienn: tối đa 3 món vừa ngân sách calo còn lại, ưu tiên đạm khi còn thiếu, món nhẹ khi đã đủ
def rescue_suggestions(
    foods: dict[str, CatalogFood], remaining_calories: int, protein_missing: bool,
) -> tuple[MealSuggestion, ...]:
    if remaining_calories < 150:
        return ()
    budget = Decimal(min(remaining_calories, 500))
    menu = [foods[key] for key in RESCUE_FOODS]
    if protein_missing:
        menu.sort(key=lambda food: -Decimal(str(food.label.macros.protein_g or 0))
                  / Decimal(str(food.label.kcal)))
    else:
        menu.sort(key=lambda food: food.label.kcal)
    result = []
    for food in menu:
        label = food.label
        grams = budget * Decimal(str(label.reference_amount)) / Decimal(str(label.kcal))
        amount = min(200, int(grams // 10 * 10))
        if amount < 50:
            continue
        item = meal_item(label, amount)
        result.append(MealSuggestion(label.name, food.id, label, amount, item.calories,
                                     macros=item.macros))
        if len(result) == 3:
            break
    return tuple(result)


# nnkienn: đọc lượng gram nói hoặc gõ rõ ràng, giữ lại cả đoạn chưa nhận dạng
def text_suggestions(text: str, foods: dict[str, CatalogFood]) -> tuple[MealSuggestion, ...]:
    text = re.sub(r"^(?:(?:tôi|mình|em)\s+)?(?:đã\s+)?ăn\s+", "", text, flags=re.IGNORECASE)
    parts = [part.strip(" .") for part in MEAL_SEPARATOR.split(text) if part.strip(" .")]
    if not 1 <= len(parts) <= 12:
        raise InvalidMeal("Nhập từ 1 đến 12 món, ngăn cách bằng dấu phẩy.")
    result = []
    for part in parts:
        match = re.fullmatch(rf"{GRAMS}\s*(?P<name>[^\d].*)", part, re.IGNORECASE)
        if match is None:
            match = re.fullmatch(rf"(?P<name>.+?)\s+{GRAMS}", part, re.IGNORECASE)
        if match is None:
            counted = COUNTED_PORTION.fullmatch(part)
            if counted:
                result.append(replace(
                    food_suggestion(counted["name"], foods), portion_text=counted["portion"],
                ))
            else:
                result.append(food_suggestion(part, foods))
        else:
            amount = float(match["amount"].replace(",", "."))
            if not 0 < amount <= 3000:
                raise InvalidMeal("Khẩu phần phải lớn hơn 0 và tối đa 3.000 g.")
            result.append(food_suggestion(match["name"].strip(), foods, amount))
    return tuple(result)


# nnkienn: tạo bản nháp, xác nhận và trả tổng ngày theo quyền của phiên
class MealService:
    # nnkienn: kết nối nguồn nhãn mã vạch và kho món đã kiểm chứng
    def __init__(
        self, meals: MealStore, health: HealthStore, catalog: FoodCatalog,
        limit_lookup: Callable[[str], Awaitable[None]], foods: dict[str, CatalogFood],
        search: FoodSearch, limit_search: Callable[[str], Awaitable[None]],
    ) -> None:
        self.meals = meals
        self.health = health
        self.catalog = catalog
        self.limit_lookup = limit_lookup
        self.foods = foods
        self.search = search
        self.limit_search = limit_search

    # nnkienn: tra sản phẩm trước khi người dùng xác nhận khẩu phần
    async def product(self, actor: Actor, barcode: str) -> FoodLabel:
        authorize(actor, "read", actor.profile_id)
        await self.limit_lookup(str(actor.profile_id))
        return await self.catalog.by_barcode(barcode)

    # nnkienn: tra tên và biệt danh để sửa món chưa khớp sau khi nhận dạng
    async def find_foods(
        self, actor: Actor, query: str, limit: int, offset: int,
    ) -> list[CatalogFood]:
        authorize(actor, "read", actor.profile_id)
        await self.limit_search(str(actor.profile_id))
        return [self.foods[key] for key in await self.search.search(query, limit, offset)]

    # nnkienn: mở rộng gợi ý cho món chưa khớp tên mà không tự gán mã hay calo
    async def recognize_text(self, actor: Actor, text: str) -> tuple[MealSuggestion, ...]:
        await self.require_recognition(actor)
        suggestions = text_suggestions(text, self.foods)
        unmatched = {item.name for item in suggestions if item.food_id is None}
        if not unmatched:
            return suggestions
        await self.limit_search(str(actor.profile_id))
        names = tuple(sorted(unmatched))
        matches = dict(zip(names, await gather(*(self.search.search(name, 3) for name in names)),
                           strict=True))
        return tuple(replace(item, candidates=tuple(self.foods[key] for key in matches[item.name]))
                     if item.food_id is None else item for item in suggestions)

    # nnkienn: chỉ trích nội dung cho người dùng đã có quyền ghi nhật ký
    async def require_recognition(self, actor: Actor) -> None:
        authorize(actor, "write_meal", actor.profile_id)
        async with self.meals.transaction():
            await require_health(self.health, actor.profile_id)

    # nnkienn: đối chiếu tên món trong ảnh với kho sau khi đã kiểm quyền tải lên
    async def recognize_photo(
        self, vision: VisionClient, image: bytes,
    ) -> tuple[MealSuggestion, ...]:
        catalog_names = ", ".join(food.label.name for food in self.foods.values())
        result = await read_photo(
            vision, image, MEAL_PHOTO_V1, MealPhotoNames, prompt=f"Kho tham chiếu: {catalog_names}",
        )
        return tuple(food_suggestion(name, self.foods) for name in dict.fromkeys(result.names))

    # nnkienn: ngày, loại bữa và thông tin khẩu phần được chốt tại thời điểm tạo bản nháp
    async def draft(
        self, actor: Actor, portions: Sequence[ManualPortion | BarcodePortion | CatalogPortion],
        day: date | None = None, meal_type: MealType | None = None,
    ) -> Meal:
        profile_id = actor.profile_id
        authorize(actor, "write_meal", profile_id)
        async with self.meals.transaction():
            await require_health(self.health, profile_id)

        labels: dict[str, FoodLabel] = {}
        items = []
        for portion in portions:
            if isinstance(portion, BarcodePortion):
                if portion.barcode not in labels:
                    await self.limit_lookup(str(actor.profile_id))
                    labels[portion.barcode] = await self.catalog.by_barcode(portion.barcode)
                label = labels[portion.barcode]
                if label.unit != portion.unit:
                    raise InvalidMeal("Đơn vị không khớp với nhãn. Hãy tra lại mã vạch.")
            elif isinstance(portion, CatalogPortion):
                food = self.foods.get(portion.food_id)
                if food is None:
                    raise InvalidMeal("Món đã chọn không có trong kho.")
                label = food.label
            else:
                label = portion.label
            items.append(meal_item(label, portion.amount))

        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            profile, _ = await require_health(self.health, profile_id)
            now = datetime.now(UTC)
            day = tracking_day(day, now.astimezone(ZoneInfo(profile.timezone)).date())
            meal = Meal(
                uuid4(), day, now, tuple(items), sum(item.calories for item in items),
                macros=sum_macros(item.macros for item in items), meal_type=meal_type,
            )
            await self.meals.add(profile_id, meal)
        return meal

    # nnkienn: đọc chi tiết bữa theo phiên để chỉnh sửa hoặc xem lại
    async def get(self, actor: Actor, meal_id: UUID) -> Meal:
        authorize(actor, "read", actor.profile_id)
        async with self.meals.transaction():
            await require_health(self.health, actor.profile_id)
            return await self.meals.get(actor.profile_id, meal_id)

    # nnkienn: tính lại khẩu phần từ nhãn đã chốt trong bữa, không lấy calo từ client
    async def edit_portions(self, actor: Actor, meal_id: UUID, amounts: list[float]) -> Meal:
        profile_id = actor.profile_id
        authorize(actor, "write_meal", profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            await require_health(self.health, profile_id)
            meal = await self.meals.get(profile_id, meal_id)
            if meal.confirmed_at is None:
                raise HealthConflict("Chỉ chỉnh khẩu phần của bữa đã xác nhận.")
            if len(amounts) != len(meal.items):
                raise InvalidMeal("Cần gửi đúng số khẩu phần của bữa ăn.")
            items = tuple(meal_item(item.food, amount) for item, amount in zip(meal.items, amounts))
            updated = replace(
                meal, items=items, calories=sum(item.calories for item in items),
                macros=sum_macros(item.macros for item in items),
            )
            await self.meals.save_portions(profile_id, updated)
            return updated

    # nnkienn: xác nhận lặp lại vẫn giữ nguyên bản ghi và thời điểm xác nhận đầu tiên
    async def confirm(self, actor: Actor, meal_id: UUID) -> Meal:
        profile_id = actor.profile_id
        authorize(actor, "write_meal", profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            await require_health(self.health, profile_id)
            return await self.meals.confirm(profile_id, meal_id, datetime.now(UTC))

    # nnkienn: xóa bản ghi của chính chủ để loại phần đã ghi khỏi tổng ngày
    async def delete(self, actor: Actor, meal_id: UUID) -> None:
        authorize(actor, "write_meal", actor.profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(actor.profile_id)
            await self.meals.delete(actor.profile_id, meal_id)

    # nnkienn: dùng mục tiêu đã có và lấy tổng cùng danh sách trong một giao dịch
    async def today(self, actor: Actor, limit: int, offset: int) -> DailyMeals:
        profile_id = actor.profile_id
        authorize(actor, "read", profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            profile, revision = await require_health(self.health, profile_id)
            day = datetime.now(ZoneInfo(profile.timezone)).date()
            targets = await effective_targets(self.health, profile_id, profile, revision, day)
            goal = targets.calories
            calories, macros, count, meals, groups = await self.meals.confirmed(
                profile_id, day, limit, offset,
            )

        # nnkienn: ngân sách còn lại chỉ có ý nghĩa khi tổng đã ăn đầy đủ
        def remaining(target: int, consumed: float | None) -> float | None:
            if consumed is None:
                return None
            return round_half_up(target - Decimal(str(consumed)), 2)

        return DailyMeals(
            day, goal, calories, goal - calories, count, meals,
            MealMacros(targets.protein_g, targets.fat_g, targets.carb_g), macros,
            MealMacros(
                remaining(targets.protein_g, macros.protein_g),
                remaining(targets.fat_g, macros.fat_g),
                remaining(targets.carb_g, macros.carb_g),
            ),
            groups,
        )

    # nnkienn: gợi ý món từ phần calo và đạm còn lại của hôm nay do tổng ngày tính
    async def rescue(self, actor: Actor) -> tuple[MealSuggestion, ...]:
        daily = await self.today(actor, 1, 0)
        protein = daily.remaining_macros.protein_g
        missing = protein is None or protein > 0
        return rescue_suggestions(self.foods, daily.remaining_calories, missing)

    # nnkienn: trả lịch sử bữa đã xác nhận theo ngày địa phương và phân trang
    async def history(self, actor: Actor, day: date, limit: int, offset: int) -> MealHistoryDay:
        profile_id = actor.profile_id
        authorize(actor, "read", profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            profile, _ = await require_health(self.health, profile_id)
            tracking_day(day, datetime.now(ZoneInfo(profile.timezone)).date())
            calories, macros, count, meals, groups = await self.meals.confirmed(
                profile_id, day, limit, offset,
            )
        return MealHistoryDay(day, calories, count, meals, macros, groups)
