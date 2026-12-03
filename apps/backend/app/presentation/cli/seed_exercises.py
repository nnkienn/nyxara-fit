import asyncio

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import FIXTURE_DIRECTORY, get_service_settings
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.database import create_database_engine


# nnkienn: nạp fixture công khai từ lệnh seed
async def main() -> None:
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    engine = create_database_engine(get_service_settings())
    try:
        async with AsyncSession(engine) as db, db.begin():
            await seed_catalog(db, entries)
    finally:
        await engine.dispose()
    print(f"Đã nạp {len(entries)} bài tập.")


if __name__ == "__main__":
    asyncio.run(main())
