from datetime import date, datetime
from typing import Protocol
from uuid import UUID

from app.domain.ports.health import HealthStore


# nnkienn: lưu lựa chọn nghỉ cùng phiên bản lịch tuần
class PlanStore(HealthStore, Protocol):
    # nnkienn: chỉ hoàn tác bản ghi nghỉ chưa bắt đầu tập
    async def set_session_rest(
        self, plan_id: UUID, day: date, skipped_on: date | None, now: datetime,
    ) -> None: ...
