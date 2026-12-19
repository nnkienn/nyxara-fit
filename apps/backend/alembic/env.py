import asyncio

from alembic import context
from sqlalchemy.engine import Connection

from app.config import get_service_settings
from app.infrastructure.adapters.auth import models as auth_models  # noqa: F401
from app.infrastructure.adapters.exercises import models as exercise_models  # noqa: F401
from app.infrastructure.adapters.health import models as health_models  # noqa: F401
from app.infrastructure.adapters.llm import models as llm_models  # noqa: F401
from app.infrastructure.adapters.meals import models as meal_models  # noqa: F401
from app.infrastructure.adapters.privacy import models as privacy_models  # noqa: F401
from app.infrastructure.adapters.tracking import models as tracking_models  # noqa: F401
from app.infrastructure.database import Base, create_database_engine


# nnkienn: áp dụng migration qua kết nối Postgres hiện tại
def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


# nnkienn: chạy Alembic bằng kết nối async của backend
async def run_online() -> None:
    engine = create_database_engine(get_service_settings())
    try:
        async with engine.connect() as connection:
            await connection.run_sync(run_migrations)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    context.configure(url=get_service_settings().database_url, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
else:
    asyncio.run(run_online())
