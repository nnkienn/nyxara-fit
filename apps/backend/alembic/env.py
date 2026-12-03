import asyncio

from alembic import context
from sqlalchemy.engine import Connection

from app.config import get_service_settings
from app.infrastructure.auth_models import metadata
from app.infrastructure.database import create_database_engine


# nnkienn: áp dụng migration qua kết nối Postgres hiện tại
def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=metadata)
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
    context.configure(url=get_service_settings().database_url, target_metadata=metadata)
    with context.begin_transaction():
        context.run_migrations()
else:
    asyncio.run(run_online())
