import re
from dataclasses import asdict
from math import isfinite
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.schema import Table

from app.domain.training.catalog import CatalogExercise, ExerciseGuide
from app.domain.training.exercises import Exercise
from app.infrastructure.adapters.exercises.models import exercise_guides, exercises

catalog_schema = TypeAdapter(list[CatalogExercise])


# nnkienn: đọc và kiểm tra kho bài tập trước khi mở giao dịch seed
def load_catalog(path: Path) -> list[CatalogExercise]:
    entries = catalog_schema.validate_json(path.read_bytes())
    if not entries or len({entry.exercise.id for entry in entries}) != len(entries):
        raise ValueError("Kho bài tập rỗng hoặc trùng id.")
    for entry in entries:
        exercise, guide = entry.exercise, entry.guide
        links = [guide.video_url] if guide.video_url else []
        if guide.image_credit:
            links.extend((guide.image_credit.source, guide.image_credit.license_url))
        for link in links:
            location = urlsplit(link)
            if location.scheme != "https" or not location.hostname:
                raise ValueError(f"Liên kết bài tập phải dùng HTTPS: {exercise.id}")
        if (
            not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", exercise.id)
            or entry.met is None or not isfinite(entry.met) or entry.met < 1
            or entry.met_code is None or not re.fullmatch(r"[0-9]{5}", entry.met_code)
            or not 1 <= exercise.level <= 3
            or set(exercise.joint_load) != {"knee", "back", "shoulder"}
            or any(load not in (0, 1, 2) for load in exercise.joint_load.values())
            or not exercise.settings
            or not exercise.settings <= {"gym", "home"}
            or not guide.steps
            or any(not step.strip() for step in guide.steps)
            or guide.image_url != f"/exercise-images/{exercise.id}.webp"
            or not (path.parent / guide.image_url.removeprefix("/")).is_file()
            or (guide.video_verified and not guide.video_url)
        ):
            raise ValueError(f"Bài tập có dữ liệu không hợp lệ: {exercise.id}")
    return entries


# nnkienn: dùng cùng khoá để cập nhật fixture mà không sinh bản ghi trùng
async def upsert_catalog_rows(
    db: AsyncSession, table: Table, key: str, rows: list[dict], *, keep: tuple[str, ...] = ()
) -> None:
    statement = insert(table).values(rows)
    await db.execute(
        statement.on_conflict_do_update(
            index_elements=[table.c[key]],
            set_={
                column.name: statement.excluded[column.name]
                for column in table.columns
                if column.name != key and column.name not in keep
            },
        )
    )


# nnkienn: ghi bài và hướng dẫn nguyên tử trong giao dịch của bên gọi
async def seed_catalog(db: AsyncSession, entries: list[CatalogExercise]) -> None:
    exercise_rows = [
        {
            **asdict(entry.exercise),
            "group": entry.group,
            "timed": entry.timed,
            "equipment": sorted(entry.exercise.equipment),
            "settings": sorted(entry.exercise.settings),
        }
        for entry in entries
    ]
    guide_rows = [{"exercise_id": entry.exercise.id, **asdict(entry.guide)} for entry in entries]
    await upsert_catalog_rows(db, exercises, "id", exercise_rows)
    await upsert_catalog_rows(
        db, exercise_guides, "exercise_id", guide_rows, keep=("video_url", "video_verified")
    )


# nnkienn: đọc bài cùng hướng dẫn từ cùng kho đã seed
async def query_catalog(db: AsyncSession, exercise_id: str | None = None) -> list[CatalogExercise]:
    query = (
        select(
            *exercises.c,
            *(column for column in exercise_guides.c if column.name != "exercise_id"),
        )
        .join(exercise_guides)
        .order_by(exercises.c.id)
    )
    if exercise_id is not None:
        query = query.where(exercises.c.id == exercise_id)
    rows = (await db.execute(query)).mappings()
    return catalog_schema.validate_python(
        [
            {
                "group": row["group"],
                "timed": row["timed"],
                "exercise": {key: row[key] for key in Exercise.__dataclass_fields__},
                "guide": {
                    key: (tuple(row[key] or ()) if key == "steps_en" else row[key])
                    for key in ExerciseGuide.__dataclass_fields__
                },
            }
            for row in rows
        ]
    )
