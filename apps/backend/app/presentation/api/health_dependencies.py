from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request

from app.application.health import HealthService
from app.infrastructure.adapters.health.store import SQLHealthStore


# nnkienn: tạo use case sức khỏe với kho Postgres theo request
async def health_service(request: Request) -> AsyncIterator[HealthService]:
    async with request.app.state.session_factory() as session:
        yield HealthService(SQLHealthStore(session), request.app.state.llm)


Health = Annotated[HealthService, Depends(health_service)]
