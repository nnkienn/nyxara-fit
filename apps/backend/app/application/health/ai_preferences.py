from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Actor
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

    # nnkienn: kiểm hồ sơ và sự đồng ý trước mỗi lần gọi nhà cung cấp dự phòng
    async def backup_for(self, actor: Actor, profile_id: UUID) -> LLMClient | None:
        if actor.profile_id != profile_id:
            return None
        async with self.store.transaction():
            allowed = await self.store.ai_consent(profile_id, self.notice)
        return self.model if allowed is True else None


# nnkienn: dùng cùng thông báo dự phòng khi đọc hoặc lưu lựa chọn chính chủ
class AIPreferences:
    # nnkienn: giữ trạng thái cấu hình kể cả khi chưa có nhà cung cấp
    def __init__(self, backup: AIBackup | None) -> None:
        self.backup = backup

    # nnkienn: kiểm đúng phiên trước khi đọc lựa chọn hoặc trạng thái cấu hình
    async def preference(self, actor: Actor) -> AIPreference:
        authorize(actor, "ai_preferences", actor.profile_id)
        backup = self.backup
        if backup is None:
            return AIPreference(None, None, None)
        async with backup.store.transaction():
            allowed = await backup.store.ai_consent(actor.profile_id, backup.notice)
        return AIPreference(backup.provider, backup.notice, allowed)

    # nnkienn: chỉ lưu lựa chọn cho phiên bản thông báo còn hiệu lực
    async def save(self, actor: Actor, notice: str, allowed: bool) -> AIPreference:
        authorize(actor, "ai_preferences", actor.profile_id)
        backup = self.backup
        if backup is None:
            raise HealthConflict("Chưa cấu hình nhà cung cấp AI dự phòng.")
        if notice != backup.notice:
            raise HealthConflict("Thông báo dùng AI đã thay đổi. Hãy tải lại và đọc trước.")
        async with backup.store.transaction():
            await backup.store.lock_profile(actor.profile_id)
            await backup.store.save_ai_consent(actor.profile_id, notice, allowed, datetime.now(UTC))
        return AIPreference(backup.provider, backup.notice, allowed)
