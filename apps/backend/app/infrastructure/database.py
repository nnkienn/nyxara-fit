from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import ServiceSettings


# nnkienn: metadata chung cho ORM và Alembic
class Base(DeclarativeBase):
    pass


# nnkienn: kết nối Postgres qua psycopg async
def create_database_engine(settings: ServiceSettings) -> AsyncEngine:
    return create_async_engine(settings.database_url, pool_pre_ping=True, hide_parameters=True)
