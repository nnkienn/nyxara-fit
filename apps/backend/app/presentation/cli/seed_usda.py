import asyncio
import csv
import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import httpx
from redis.asyncio import Redis
from sqlalchemy import cast
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.training.exercise_retrieval import unit_vector
from app.config import get_settings
from app.domain.ports.llm import Embedder
from app.infrastructure.adapters.auth.rate_limiter import RedisAuthLimiter
from app.infrastructure.adapters.exercises.catalog import upsert_catalog_rows
from app.infrastructure.adapters.llm.openai_compatible import (
    OpenAICompatibleEmbedder,
    backup_client,
)
from app.infrastructure.adapters.meals.models import Vector, usda_foods
from app.infrastructure.database import create_database_engine

USDA_ROOT = "https://fdc.nal.usda.gov/fdc-datasets/"
RELEASES = (
    (
        "SR Legacy 2018-04", USDA_ROOT + "FoodData_Central_sr_legacy_food_csv_2018-04.zip",
        "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0",
    ),
    (
        "FNDDS 2021–2023 (2024-10-31)",
        USDA_ROOT + "FoodData_Central_survey_food_json_2024-10-31.zip",
        "dfb06ae7ddc397ccd570b91c14b75438ab2ba39f64f22d321f61d4a52a77f3eb",
    ),
)
NUTRIENTS = {1008: "kcal", 1003: "protein_g", 1004: "fat_g", 1005: "carb_g"}


# nnkienn: tải về thư mục tạm và từ chối trước khi đọc nếu checksum sai
async def download(client: httpx.AsyncClient, url: str, checksum: str, path: Path) -> None:
    digest = hashlib.sha256()
    async with client.stream("GET", url) as response:
        response.raise_for_status()
        with path.open("wb") as target:
            async for part in response.aiter_bytes():
                digest.update(part)
                target.write(part)
    if digest.hexdigest() != checksum:
        raise ValueError(f"Checksum USDA không khớp: {url}")


# nnkienn: đọc dữ liệu được phát hành theo hai định dạng gốc và giữ giá trị thiếu
def read_release(path: Path, release: str) -> list[dict]:
    with ZipFile(path) as archive:
        names = {Path(name).name: name for name in archive.namelist()}

        # nnkienn: giữ bản ghi kể cả nếu USDA không công bố đủ các chất
        def entry(fdc_id: int, name: str) -> dict:
            return {"fdc_id": fdc_id, "name": name, "release": release,
                    **dict.fromkeys(NUTRIENTS.values())}

        if "surveyDownload.json" in names:
            records = []
            with archive.open(names["surveyDownload.json"]) as source:
                for food in json.load(source)["SurveyFoods"]:
                    row = entry(food["fdcId"], food["description"])
                    for part in food["foodNutrients"]:
                        field = NUTRIENTS.get(part["nutrient"]["id"])
                        if field and part.get("amount") is not None:
                            row[field] = float(part["amount"])
                    records.append(row)
            return records

        with archive.open(names["food.csv"]) as source:
            records = {
                row["fdc_id"]: entry(int(row["fdc_id"]), row["description"])
                for row in csv.DictReader(io.TextIOWrapper(source, encoding="utf-8"))
            }
        with archive.open(names["food_nutrient.csv"]) as source:
            for row in csv.DictReader(io.TextIOWrapper(source, encoding="utf-8")):
                field = NUTRIENTS.get(int(row["nutrient_id"]))
                if field and row["amount"] and row["fdc_id"] in records:
                    records[row["fdc_id"]][field] = float(row["amount"])
        return list(records.values())


# nnkienn: dùng chung adapter embedding, ghi các lô trong một giao dịch
async def seed(
    db: AsyncSession, records: list[dict], embedder: Embedder, model: str,
) -> None:
    for start in range(0, len(records), 32):
        batch = records[start:start + 32]
        vectors = await embedder.embed([row["name"] for row in batch])
        values = [
            {**row, "embedding_model": model,
             "embedding": cast(str(unit_vector(vector)), Vector())}
            for row, vector in zip(batch, vectors, strict=True)
        ]
        await upsert_catalog_rows(db, usda_foods, "fdc_id", values)


# nnkienn: xác minh cả hai bản phát hành trước khi bắt đầu nạp database
async def main() -> None:
    settings = get_settings()
    local = settings.llm_local_base_url
    if not local and not settings.llm_backup_embedding_model:
        raise SystemExit(
            "Cần LLM_LOCAL_BASE_URL hoặc API dự phòng có LLM_BACKUP_EMBEDDING_MODEL để nạp USDA."
        )
    records = []
    with TemporaryDirectory(prefix="fit-usda-") as directory:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            for index, (release, url, digest) in enumerate(RELEASES):
                path = Path(directory) / f"{index}.zip"
                await download(client, url, digest, path)
                batch = read_release(path, release)
                print(f"{release}: {len(batch)} bản ghi đã qua checksum.")
                records.extend(batch)
    engine = create_database_engine(settings)
    redis = None if local else Redis.from_url(settings.redis_url)
    try:
        client = (
            httpx.AsyncClient(base_url=str(local), trust_env=False,
                              timeout=httpx.Timeout(60, connect=2))
            if local else backup_client(settings, RedisAuthLimiter(redis))
        )
        async with client, AsyncSession(engine) as db, db.begin():
            embedder = OpenAICompatibleEmbedder(
                client, settings.food_embedding_model,
                None if local else settings.llm_backup_embedding_dimensions,
            )
            await seed(db, records, embedder, embedder.model)
    finally:
        if redis is not None:
            await redis.aclose()
        await engine.dispose()
    print(f"Đã nạp {len(records)} nguyên liệu USDA.")


if __name__ == "__main__":
    asyncio.run(main())
