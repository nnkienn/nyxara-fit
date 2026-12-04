from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request

from app.application.ai_preferences import AIBackup
from app.application.health import HealthService
from app.infrastructure.adapters.health.store import SQLHealthStore


# nnkienn: tạo use case sức khỏe với kho Postgres theo request
async def health_service(request: Request) -> AsyncIterator[HealthService]:
    state = request.app.state
    async with state.session_factory() as session:
        store = SQLHealthStore(session)
        notice = state.settings.ai_backup_notice
        backup = AIBackup(store, state.llm_backup, state.settings.llm_backup_provider, notice) \
            if state.llm_backup is not None and notice else None
        yield HealthService(store, state.llm, backup)


Health = Annotated[HealthService, Depends(health_service)]
