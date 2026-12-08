import asyncio
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.application.ai_preferences import AIBackup
from app.application.authorization import authorize
from app.application.food_search import FoodSearch
from app.application.health_profile import effective_targets, require_health, tracking_day
from app.application.prompts.food_tracking import MEAL_LOG_V1
from app.domain.auth import Actor
from app.domain.errors import HealthConflict, InvalidMeal, PhotoUnavailable
from app.domain.meals import (
    DailyMeals,
    FoodLabel,
    Meal,
    MealHistoryDay,
    MealMacros,
    MealPortion,
    MealType,
    MealUnit,
    meal_item,
    sum_macros,
)
from app.domain.numbers import round_half_up
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import LLMClient, LLMUnavailable, VisionClient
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


# nnkienn: món đã đối chiếu với kho, kèm số lượng và đơn vị người dùng nói để nhớ khẩu phần
@dataclass(frozen=True)
class CatalogPortion:
    food_id: str
    amount: float
    quantity: float | None = None
    unit: str | None = None


# nnkienn: số gram của một đơn vị gia dụng (chén, quả, ly…) kèm bản ghi nguồn
@dataclass(frozen=True)
class FoodPortion:
    unit: str
    grams: float
    source: str


# nnkienn: nhãn nguồn và tên gọi tiếng Việt đã được biên tập
@dataclass(frozen=True)
class CatalogFood:
    id: str
    label: FoodLabel
    aliases: tuple[str, ...]
    portions: tuple[FoodPortion, ...] = ()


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
    quantity: float | None = None
    unit: str | None = None


# nnkienn: kết quả ghi bữa: đã lưu (kèm calo còn lại hôm nay) hoặc cần người dùng chọn lại
@dataclass(frozen=True)
class MealLog:
    status: Literal["saved", "review"]
    suggestions: tuple[MealSuggestion, ...]
    meal: Meal | None = None
    remaining_calories: int | None = None


Quantity = Annotated[float, Field(gt=0, le=3000, allow_inf_nan=False)]
Words = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


# nnkienn: một món model tách ra, số và đơn vị còn phải đối chiếu với lời người dùng
class MealMention(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Words
    quantity: Quantity | None
    unit: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True,
                                           max_length=20)] | None


# nnkienn: tối đa 12 món cho một lần ghi
class MealMentions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: Annotated[list[MealMention], Field(max_length=12)]


# nnkienn: JSON Schema ép model trả đúng dạng (decode có ràng buộc), giới hạn kiểm ở Pydantic
MEAL_MENTIONS_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["items"],
    "properties": {"items": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "required": ["name", "quantity", "unit"],
        "properties": {
            "name": {"type": "string"},
            "quantity": {"type": ["number", "null"]},
            "unit": {"type": ["string", "null"]},
        },
    }}},
}
UNIT_ALIASES = {"bát": "chén", "trái": "quả", "cốc": "ly", "thìa": "muỗng",
                "gam": "g", "gram": "g", "gr": "g"}
UNITS = ("g", "gam", "gram", "gr", "ml", "chén", "bát", "tô", "ly", "cốc", "quả", "trái", "cái",
         "lát", "cuốn", "bắp", "muỗng", "thìa", "miếng", "phần", "suất", "đĩa", "dĩa", "hộp", "ổ")
PHOTO_UNITS = {"chén", "ly", "quả", "lát", "cuốn", "bắp", "muỗng"}
WORD_NUMBERS = {"nửa": 0.5, "một": 1.0, "hai": 2.0, "ba": 3.0, "bốn": 4.0, "năm": 5.0}
NUMBER = r"\d+(?:[.,]\d+)?|nửa|một|hai|ba|bốn|năm"
STATED_NUMBER = re.compile(
    r"(?<![\w.,])(\d+(?:[.,]\d+)?|(?:nửa|một|hai|ba|bốn|năm)(?!\w))", re.IGNORECASE,
)
UNIT = "|".join(sorted(UNITS, key=len, reverse=True))
MENTION = re.compile(
    rf"(?:(?P<quantity>{NUMBER})\s*(?P<unit>{UNIT})?\s+)?(?P<name>.+?)"
    rf"(?:\s+(?P<after>{NUMBER})\s*(?P<after_unit>{UNIT}))?",
    re.IGNORECASE,
)
MEAL_SEPARATOR = re.compile(r"(?<!\d),|,(?!\d)|[;\n]|\s+(?:và|với|kèm)\s+", re.IGNORECASE)
EATING_PREFIX = re.compile(
    r"^(?:(?:sáng|trưa|tối|chiều)(?:\s+(?:nay|qua))?\s+)?(?:(?:tôi|mình|em)\s+)?"
    r"(?:đã\s+)?ăn(?:\s+thêm)?\s+",
    re.IGNORECASE,
)
MEAL_TYPE_WORD = re.compile(r"(?<!\w)(sáng|trưa|tối|bữa phụ|ăn vặt|xế)(?!\w)", re.IGNORECASE)
MEAL_TYPE_OF: dict[str, MealType] = {"sáng": "breakfast", "trưa": "lunch", "tối": "dinner",
                                     "bữa phụ": "snack", "ăn vặt": "snack", "xế": "snack"}


# nnkienn: đọc số người dùng viết bằng chữ số hoặc chữ (nửa, một, hai…)
def parse_number(value: str) -> float:
    return WORD_NUMBERS.get(value.lower()) or float(value.replace(",", "."))


# nnkienn: loại bữa do code đọc từ lời người dùng, không để model đoán
def stated_meal_type(text: str) -> MealType | None:
    found = {MEAL_TYPE_OF[word.lower()] for word in MEAL_TYPE_WORD.findall(text)}
    return found.pop() if len(found) == 1 else None


# nnkienn: tách món không cần LLM, dùng khi model không có hoặc gián đoạn
def text_mentions(text: str) -> list[MealMention]:
    text = EATING_PREFIX.sub("", text.strip())
    result = []
    for part in (part.strip(" .") for part in MEAL_SEPARATOR.split(text)):
        match = MENTION.fullmatch(part) if part else None
        if match is None:
            continue
        number, unit = match["quantity"], match["unit"]
        if match["after"]:
            number, unit = match["after"], match["after_unit"]
        quantity = parse_number(number) if number else None
        if quantity is not None and not 0 < quantity <= 3000:
            raise InvalidMeal("Khẩu phần phải lớn hơn 0 và tối đa 3.000 g.")
        result.append(MealMention(name=match["name"], quantity=quantity,
                                  unit=unit.lower() if unit else None))
    if not 1 <= len(result) <= 12:
        raise InvalidMeal("Nhập từ 1 đến 12 món, ngăn cách bằng dấu phẩy.")
    return result


# nnkienn: chỉ giữ số, đơn vị và tên có thật trong lời người dùng (model hay tự thêm "0,5 chén")
def grounded(mention: MealMention, text: str) -> MealMention:
    words = set(terms(text))
    numbers = {parse_number(value) for value in STATED_NUMBER.findall(text)}
    quantity = mention.quantity if mention.quantity in numbers else None
    unit = mention.unit if mention.unit and (
        mention.unit in UNITS and (set(terms(mention.unit)) <= words
                                   or re.search(rf"\d\s*{re.escape(mention.unit)}\b", text, re.I))
    ) else None
    if not set(terms(mention.name)) <= words:
        return MealMention(name=mention.name, quantity=None, unit=None)
    return MealMention(name=mention.name, quantity=quantity, unit=unit)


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


# nnkienn: ảnh chỉ được đếm theo đơn vị có trong bảng khẩu phần (không đoán gram), tối đa 10
def photo_portion(mention: MealMention) -> MealMention:
    unit = UNIT_ALIASES.get(mention.unit, mention.unit) if mention.unit else None
    if unit in PHOTO_UNITS and mention.quantity is not None and mention.quantity <= 10:
        return mention
    return mention.model_copy(update={"quantity": None, "unit": None})


# nnkienn: gram = số lượng × gram/đơn vị (khẩu phần riêng của hồ sơ trước, rồi bảng USDA)
def portion_grams(
    food: CatalogFood, quantity: float | None, unit: str | None,
    personal: dict[tuple[str, str], float],
) -> float | None:
    if quantity is None or unit is None:
        return None
    if unit == "g":
        return quantity
    per_unit = personal.get((food.id, unit)) or next(
        (portion.grams for portion in food.portions if portion.unit == unit), None,
    )
    if per_unit is None:
        return None
    grams = float(round_half_up(Decimal(str(quantity)) * Decimal(str(per_unit)), 1))
    return grams if 0 < grams <= 3000 else None


# nnkienn: chọn món chắc chắn (trùng tên, hoặc duy nhất khi khớp một phần hay đã từng ăn);
# còn lại trả ứng viên để người dùng chọn, không tự gán calo
def mention_suggestion(
    mention: MealMention, foods: dict[str, CatalogFood], search: FoodSearch,
    personal: dict[tuple[str, str], float],
) -> MealSuggestion:
    exact, partial = search.lexical(mention.name)
    eaten = {food_id for food_id, _ in personal}
    picks = exact if len(exact) == 1 else partial if not exact and len(partial) == 1 else [
        key for key in exact + partial if key in eaten
    ]
    unit = UNIT_ALIASES.get(mention.unit, mention.unit) if mention.unit else None
    portion_text = f"{mention.quantity:g} {mention.unit}" if mention.quantity and mention.unit \
        else None
    base = MealSuggestion(mention.name, portion_text=portion_text,
                          quantity=mention.quantity, unit=unit)
    if len(picks) != 1:
        return base
    food = foods[picks[0]]
    grams = portion_grams(food, mention.quantity, unit, personal)
    if grams is None:
        return replace(base, food_id=food.id, food=food.label)
    item = meal_item(food.label, grams)
    return replace(base, food_id=food.id, food=food.label, amount_g=grams,
                   calories=item.calories, macros=item.macros)


# nnkienn: gọi model với schema, hỏi lại 1 lần khi sai dạng; lỗi hoặc quá giờ thì trả None
async def model_mentions(
    model: LLMClient | VisionClient, text: str | None, image: bytes | None,
) -> list[MealMention] | None:
    prompt = text or "Ảnh bữa ăn của người dùng."
    for _ in range(2):
        try:
            async with asyncio.timeout(30 if image else 10):
                schema = MEAL_MENTIONS_SCHEMA
                raw = await (
                    model.complete_json(MEAL_LOG_V1, prompt, image=image, schema=schema)
                    if image is not None
                    else model.complete_json(MEAL_LOG_V1, prompt, schema=schema)
                )
        except (LLMUnavailable, TimeoutError):
            return None
        try:
            return MealMentions.model_validate_json(raw).items
        except ValidationError:
            continue
    return None


# nnkienn: gram mỗi đơn vị của các món ghi theo chén/quả… để lần sau dùng khẩu phần riêng
def spoken_portions(meal: Meal) -> dict[MealPortion, float]:
    return {
        item.portion: float(round_half_up(
            Decimal(str(item.amount)) / Decimal(str(item.portion.quantity)), 3))
        for item in meal.items if item.portion is not None
    }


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

    # nnkienn: chỉ trích nội dung cho người dùng đã có quyền ghi nhật ký
    async def require_recognition(self, actor: Actor) -> None:
        authorize(actor, "write_meal", actor.profile_id)
        async with self.meals.transaction():
            await require_health(self.health, actor.profile_id)

    # nnkienn: "trưa nay ăn 1 chén cơm" hoặc ảnh → tách món (model nội bộ, dự phòng có đồng ý,
    # rồi regex) → quy gram → calo do code tính → tự lưu khi mọi món chắc chắn, không thì để chọn
    async def log(
        self, actor: Actor, text: str | None, image: bytes | None,
        local: LLMClient | VisionClient | None, backup: AIBackup | None,
        day: date | None = None, meal_type: MealType | None = None,
    ) -> MealLog:
        await self.require_recognition(actor)
        mentions = await model_mentions(local, text, image) if local else None
        if mentions is None and backup is not None:
            model = await backup.backup_for(actor, actor.profile_id)
            mentions = await model_mentions(model, text, image) if model else None
        if mentions is None:
            if image is not None:
                raise PhotoUnavailable("Chưa đọc được ảnh. Bạn có thể nhập tay.")
            mentions = text_mentions(text or "")
        elif text is not None:
            mentions = [grounded(mention, text) for mention in mentions]
        else:
            mentions = [photo_portion(mention) for mention in mentions]
        return await self.log_mentions(
            actor, mentions, day, meal_type or (stated_meal_type(text) if text else None),
        )

    # nnkienn: món đã tách và đối chiếu lời người dùng → quy gram → tự lưu hoặc trả để chọn;
    # dùng chung cho màn Nhật ký và công cụ log_meal của chat coach
    async def log_mentions(
        self, actor: Actor, mentions: Sequence[MealMention],
        day: date | None = None, meal_type: MealType | None = None,
    ) -> MealLog:
        await self.require_recognition(actor)
        if not mentions:
            return MealLog("review", ())
        async with self.meals.transaction():
            personal = await self.meals.portions(actor.profile_id)
        suggestions = tuple(
            mention_suggestion(mention, self.foods, self.search, personal) for mention in mentions
        )
        if any(item.food_id is None for item in suggestions):
            await self.limit_search(str(actor.profile_id))
            found = await asyncio.gather(*(
                self.search.search(item.name, 3) for item in suggestions if item.food_id is None
            ))
            keys = iter(found)
            suggestions = tuple(
                replace(item, candidates=tuple(self.foods[key] for key in next(keys)))
                if item.food_id is None else item for item in suggestions
            )
        if any(item.amount_g is None for item in suggestions):
            return MealLog("review", suggestions)
        meal = await self.draft(actor, [
            CatalogPortion(item.food_id, item.amount_g, item.quantity, item.unit)
            for item in suggestions if item.food_id is not None and item.amount_g is not None
        ], day, meal_type)
        meal = await self.confirm(actor, meal.id)
        daily = await self.today(actor, 1, 0)
        return MealLog("saved", suggestions, meal, daily.remaining_calories)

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
                if portion.quantity is not None and portion.unit and portion.unit != "g":
                    spoken = MealPortion(food.id, portion.quantity, portion.unit)
                    items.append(meal_item(label, portion.amount, spoken))
                    continue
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
            items = tuple(meal_item(item.food, amount, item.portion)
                          for item, amount in zip(meal.items, amounts))
            updated = replace(
                meal, items=items, calories=sum(item.calories for item in items),
                macros=sum_macros(item.macros for item in items),
            )
            await self.meals.save_portions(profile_id, updated)
            await self.meals.remember_portions(profile_id, spoken_portions(updated),
                                               datetime.now(UTC))
            return updated

    # nnkienn: xác nhận lặp lại vẫn giữ nguyên bản ghi và thời điểm xác nhận đầu tiên
    async def confirm(self, actor: Actor, meal_id: UUID) -> Meal:
        profile_id = actor.profile_id
        authorize(actor, "write_meal", profile_id)
        async with self.meals.transaction():
            await self.health.lock_profile(profile_id)
            await require_health(self.health, profile_id)
            now = datetime.now(UTC)
            meal = await self.meals.confirm(profile_id, meal_id, now)
            await self.meals.remember_portions(profile_id, spoken_portions(meal), now)
            return meal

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
