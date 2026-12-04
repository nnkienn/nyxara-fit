from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from app.application.authorization import authorize
from app.domain.auth import Actor
from app.domain.errors import HealthConflict
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import LLMClient


# nnkienn: trả nhà cung cấp và lựa chọn đúng phiên bản để web/app hiện màn đồng ý
@dataclass(frozen=True)
class AIPreference:
    provider: str | None
    notice: str | None
    allowed: bool | None


# nnkienn: kiểm lựa chọn trên hồ sơ đích ngay trước khi kết nối bên thứ ba
class AIBackup:
    # nnkienn: nối model dự phòng với lựa chọn đúng nhà cung cấp của hồ sơ
    def __init__(self, store: HealthStore, model: LLMClient, provider: str, notice: str) -> None:
        self.store = store
        self.model = model
        self.provider = provider
        self.notice = notice

    # nnkienn: chỉ đọc lựa chọn sau khi kiểm đúng phiên chính chủ
    async def preference(self, actor: Actor) -> AIPreference:
        authorize(actor, "ai_preferences", actor.profile_id)
        async with self.store.transaction():
            allowed = await self.store.ai_consent(actor.profile_id, self.notice)
        return AIPreference(self.provider, self.notice, allowed)

    # nnkienn: người dùng có thể thu hồi và không ghi đè phiên bản đã đổi
    async def save(self, actor: Actor, notice: str, allowed: bool) -> AIPreference:
        authorize(actor, "ai_preferences", actor.profile_id)
        if notice != self.notice:
            raise HealthConflict("Thông báo dùng AI đã thay đổi. Hãy tải lại và đọc trước.")
        async with self.store.transaction():
            await self.store.lock_profile(actor.profile_id)
            await self.store.save_ai_consent(actor.profile_id, notice, allowed, datetime.now(UTC))
        return AIPreference(self.provider, self.notice, allowed)

    # nnkienn: cả quyền và trạng thái đồng ý do server xác định
    async def allowed_for(self, actor: Actor, profile_id: UUID) -> bool:
        if actor.profile_id != profile_id:
            return False
        async with self.store.transaction():
            return await self.store.ai_consent(profile_id, self.notice) is True
