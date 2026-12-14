import re
from dataclasses import dataclass
from datetime import UTC, datetime

from app.application.auth.authorization import authorize
from app.application.health.profile import HEALTH_CONSENT_VERSION, require_consent
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict
from app.domain.health.memory import MemoryChange, MemoryKind
from app.domain.nutrition.dishes import Dish
from app.domain.ports.health import HealthStore
from app.domain.text import terms

SPICE = {"none": "không cay", "mild": "ít cay", "hot": "cay"}
WORKOUT_TIME = {"morning": "buổi sáng", "afternoon": "buổi chiều", "evening": "buổi tối"}


# nnkienn: mã đã kiểm và tên món thuộc kho đã duyệt
@dataclass(frozen=True)
class MemoryOption:
    value: str
    name: str


# nnkienn: trả giá trị đã xác nhận và danh sách lựa chọn cho Cài đặt
@dataclass(frozen=True)
class MemoryField:
    kind: MemoryKind
    value: str | None
    options: tuple[MemoryOption, ...]


# nnkienn: quản lý các mục sở thích có cấu trúc theo quyền chính chủ
class UserMemoryService:
    # nnkienn: dùng danh mục món hiện hành để kiểm lựa chọn và bí danh
    def __init__(self, store: HealthStore, dishes: dict[str, Dish]) -> None:
        self.store = store
        self.dishes = dishes
        self.options: dict[MemoryKind, dict[str, str]] = {
            "spice": SPICE,
            "usual_dish": {dish.id: dish.name_vi for dish in dishes.values()},
            "workout_time": WORKOUT_TIME,
        }

    # nnkienn: tải sở thích đã lưu kèm các lựa chọn hợp lệ
    async def settings(self, actor: Actor) -> tuple[MemoryField, ...]:
        profile = actor.profile_id
        authorize(actor, "user_memory", profile)
        async with self.store.transaction():
            await require_consent(self.store, profile)
            return self.fields(await self.store.user_memory(profile))

    # nnkienn: khoá hồ sơ và kiểm lại đồng ý trước khi thay đổi
    async def save(
        self, actor: Actor, kind: MemoryKind, value: str | None,
    ) -> tuple[MemoryField, ...]:
        profile = actor.profile_id
        authorize(actor, "user_memory", profile)
        if value is not None and value not in self.options[kind]:
            raise HealthConflict("Lựa chọn này đã đổi. Bạn mở lại Cài đặt để chọn nhé.")
        async with self.store.transaction():
            await self.store.lock_profile(profile)
            await require_consent(self.store, profile)
            await self.store.save_user_memory(profile, kind, value, datetime.now(UTC))
            return self.fields(await self.store.user_memory(profile))

    # nnkienn: dùng cùng thứ tự và các mã lựa chọn trên web và Expo
    def fields(self, saved: dict[MemoryKind, str]) -> tuple[MemoryField, ...]:
        return tuple(
            MemoryField(kind, saved.get(kind), tuple(MemoryOption(key, name)
                                                    for key, name in options.items()))
            for kind, options in self.options.items()
        )

    # nnkienn: chỉ tạo đề xuất từ lời tự khai rõ ràng và món khớp duy nhất trong kho
    async def propose(self, actor: Actor, message: str) -> MemoryChange | None:
        intent = " ".join(terms(message))
        match = re.fullmatch(
            r"(?:(?:nho|luu)(?: giup)? )?(?:minh|toi|em) (.+?)(?: nha| nhe)?", intent,
        )
        if not match or "?" in message:
            return None
        statement = match[1]
        change = MemoryChange("spice", "none") if statement == "khong an cay" else None
        for kind, options, prefix in (
            ("spice", SPICE, r"(?:thich )?an "),
            ("workout_time", WORKOUT_TIME, r"(?:hay |thuong |thich )tap (?:vao )?"),
        ):
            for value, label in options.items():
                normalized = " ".join(terms(label))
                if re.fullmatch(prefix + normalized, statement):
                    change = MemoryChange(kind, value)
        if meal := re.fullmatch(r"(?:hay|thuong|thich) an (.+)", statement):
            matches = [
                dish.id for dish in self.dishes.values()
                if meal[1] in {" ".join(terms(name)) for name in (dish.name_vi, *dish.aliases)}
            ]
            if len(matches) == 1:
                change = MemoryChange("usual_dish", matches[0])
        if change:
            profile = actor.profile_id
            authorize(actor, "user_memory", profile)
            async with self.store.transaction():
                await require_consent(self.store, profile)
        return change

    # nnkienn: diễn giải lựa chọn có cấu trúc cho lời đề xuất xác nhận
    def describe(self, change: MemoryChange) -> str:
        label = self.options[change.kind][change.value]
        match change.kind:
            case "spice":
                return f"thích ăn {label}"
            case "usual_dish":
                return f"hay ăn {label}"
            case "workout_time":
                return f"thường tập {label}"

    # nnkienn: chỉ đưa lựa chọn đã xác nhận vào bối cảnh của model nội bộ
    async def context(self, actor: Actor) -> str:
        profile = actor.profile_id
        authorize(actor, "chat", profile)
        async with self.store.transaction():
            if await self.store.consent_version(profile) != HEALTH_CONSENT_VERSION:
                return ""
            saved = await self.store.user_memory(profile)
        return ", ".join(
            self.describe(MemoryChange(kind, value)) for kind, value in saved.items()
            if value in self.options[kind]
        )
