import json
from collections import Counter

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import FIXTURE_DIRECTORY, get_service_settings
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.exercises.models import exercise_guides, exercises
from app.infrastructure.database import create_database_engine


# nnkienn: seed phải từ chối liên kết video thiếu HTTPS trước khi nhập dữ liệu
def test_catalog_rejects_insecure_video_link(tmp_path):
    [entry, *_] = json.loads((FIXTURE_DIRECTORY / "exercises.json").read_text())
    entry["guide"]["video_url"] = "http://example.org/video"
    path = tmp_path / "exercises.json"
    path.write_text(json.dumps([entry]))
    with pytest.raises(ValueError, match="HTTPS"):
        load_catalog(path)


# nnkienn: kiểm fixture 25/20/15 và seed lặp không sinh bản ghi trùng
@pytest.mark.anyio
async def test_exercise_catalog_seed():
    entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
    assert Counter(entry.group for entry in entries) == {"gym": 25, "home": 20, "gentle": 15}
    engine = create_database_engine(get_service_settings())
    try:
        async with AsyncSession(engine) as db:
            await seed_catalog(db, entries)
            await seed_catalog(db, entries)
            ids = [entry.exercise.id for entry in entries]
            assert (
                await db.scalar(
                    select(func.count()).select_from(exercises).where(exercises.c.id.in_(ids))
                )
                == 60
            )
            assert (
                await db.scalar(
                    select(func.count())
                    .select_from(exercise_guides)
                    .where(exercise_guides.c.exercise_id.in_(ids))
                )
                == 60
            )
            await db.rollback()
    finally:
        await engine.dispose()
