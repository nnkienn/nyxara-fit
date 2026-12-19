import asyncio
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import partial
from uuid import UUID

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict
from app.domain.health.redaction import redact_identifiers, redact_messages
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import Embedder, LLMClient, LLMUnavailable, ToolReply, VisionClient

BackupAuth = Callable[[], Awaitable[tuple[str, ...] | None]]


# nnkienn: một cổng duy nhất kiểm đồng ý ngay trước mỗi lượt gọi và lọc định danh cho mọi API ngoài
class ExternalClient:
    # nnkienn: giữ nguyên tên model, provider gốc và cụm tên món cần bảo vệ khỏi bộ lọc tên
    def __init__(
        self,
        inner: object,
        authorize_call: BackupAuth,
        *,
        protected_phrases: Sequence[str] = (),
    ) -> None:
        self._inner = inner
        self._authorize = authorize_call
        self._protected_phrases = tuple(protected_phrases)
        self.model = getattr(inner, "model", type(inner).__name__)
        self.provider = getattr(inner, "provider", "local")

    # nnkienn: kiểm lại đồng ý trước từng lượt gửi và đọc tên gia đình để lọc định danh
    async def _require_names(self) -> tuple[str, ...]:
        names = await self._authorize()
        if names is None:
            raise LLMUnavailable
        return names

    # nnkienn: kiểm đồng ý và lọc system/prompt trước mọi lượt hoàn tất JSON hoặc ảnh ra API ngoài
    async def complete_json(
        self, system: str, prompt: str, *,
        image: bytes | None = None, schema: dict | None = None,
    ) -> str:
        names = await self._require_names()
        clean_system = redact_identifiers(
            system, names, protected_phrases=self._protected_phrases,
        )
        clean_prompt = redact_identifiers(
            prompt, names, protected_phrases=self._protected_phrases,
        )
        if image is None:
            return await self._inner.complete_json(clean_system, clean_prompt, schema=schema)
        return await self._inner.complete_json(
            clean_system, clean_prompt, image=image, schema=schema,
        )

    # nnkienn: kiểm đồng ý và lọc lịch sử, tóm tắt, tin hiện tại, kết quả/lỗi công cụ ra API ngoài
    async def complete_tools(self, messages: list[dict], tools: list[dict]) -> ToolReply:
        names = await self._require_names()
        return await self._inner.complete_tools(
            redact_messages(messages, names, protected_phrases=self._protected_phrases),
            tools,
        )

    # nnkienn: kiểm đồng ý và lọc định danh trước khi gọi embedding API ngoài (ngân sách gắn ở HTTP)
    async def embed(self, texts: list[str]) -> list[list[float]]:
        names = await self._require_names()
        scrubbed = [
            redact_identifiers(text, names, protected_phrases=self._protected_phrases)
            for text in texts
        ]
        return await self._inner.embed(scrubbed)


# nnkienn: trả nhà cung cấp và lựa chọn đúng phiên bản để web/app hiện màn đồng ý
@dataclass(frozen=True)
class AIPreference:
    provider: str | None
    notice: str | None
    allowed: bool | None


# nnkienn: kiểm lựa chọn trên hồ sơ đích ngay trước mỗi kết nối bên thứ ba
class AIBackup:
    # nnkienn: nối model chữ và ảnh dự phòng với lựa chọn đúng nhà cung cấp và danh mục tên món
    def __init__(
        self, store: HealthStore, model: LLMClient, provider: str, notice: str,
        *, vision: VisionClient | None = None, protected_phrases: Sequence[str] = (),
    ) -> None:
        self.store = store
        self.model = model
        self.vision = vision
        self.provider = provider
        self.notice = notice
        self.protected_phrases = tuple(protected_phrases)
        self._lock = asyncio.Lock()

    # nnkienn: kiểm đồng ý đúng thông báo và đọc tên gia đình, tuần tự hoá trên phiên DB dùng chung
    async def _consented_names(self, actor: Actor, profile_id: UUID) -> tuple[str, ...] | None:
        if actor.profile_id != profile_id:
            return None
        async with self._lock:
            return await self.store.ai_consent_names(profile_id, self.notice)

    # nnkienn: kiểm hồ sơ đích và trả client gắn quyền trực tiếp cho đúng hồ sơ đó
    async def _gated(
        self,
        actor: Actor,
        profile_id: UUID,
        inner: object,
    ) -> ExternalClient | None:
        authorize_call = partial(self._consented_names, actor, profile_id)
        if await authorize_call() is None:
            return None
        return ExternalClient(
            inner, authorize_call, protected_phrases=self.protected_phrases,
        )

    # nnkienn: kiểm hồ sơ và sự đồng ý trước mỗi lần gọi nhà cung cấp dự phòng
    async def backup_for(self, actor: Actor, profile_id: UUID) -> LLMClient | None:
        return await self._gated(actor, profile_id, self.model)

    # nnkienn: trả model ảnh của API ngoài có kiểm lại đồng ý và lọc định danh theo từng lượt
    async def vision_for(self, actor: Actor, profile_id: UUID) -> VisionClient | None:
        if self.vision is None:
            return None
        return await self._gated(actor, profile_id, self.vision)

    # nnkienn: trả embedder API ngoài gắn trực tiếp quyền đồng ý và lọc định danh của đúng hồ sơ
    async def embedder_for(
        self,
        actor: Actor,
        profile_id: UUID,
        embedder: Embedder,
    ) -> Embedder | None:
        return await self._gated(actor, profile_id, embedder)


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
            raise HealthConflict("Chưa cấu hình nhà cung cấp AI bên ngoài.")
        if notice != backup.notice:
            raise HealthConflict("Thông báo dùng AI đã thay đổi. Hãy tải lại và đọc trước.")
        async with backup.store.transaction():
            await backup.store.lock_profile(actor.profile_id)
            await backup.store.save_ai_consent(actor.profile_id, notice, allowed, datetime.now(UTC))
        return AIPreference(backup.provider, backup.notice, allowed)
