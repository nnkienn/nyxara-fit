import asyncio
from math import log2
from statistics import median
from time import perf_counter

import httpx

from app.application.training.exercise_retrieval import ExerciseRetriever, bm25, guide_passages
from app.config import FIXTURE_DIRECTORY, get_settings
from app.infrastructure.adapters.exercises.catalog import load_catalog
from app.infrastructure.adapters.llm.openai_compatible import (
    LocalReranker,
    OpenAICompatibleEmbedder,
)

GOLDEN_V1 = (
    ("chong day tuong lam sao", "wall-push-up:steps"),
    ("Đứng lên và ngồi xuống ghế thế nào?", "chair-squat:steps"),
    ("Tập nâng gót có vịn cần tránh lỗi gì?", "heel-raise-support:mistake"),
    ("Khi gập hông sát tường thì làm gì?", "hip-hinge-wall:steps"),
    ("How do I do the dead bug exercise?", "dead-bug:steps"),
    ("Tập plank nghiêng chống gối như thế nào?", "side-plank-knees:steps"),
    ("Lỗi thường gặp khi tập đẩy chân trên máy là gì?", "leg-press:mistake"),
    ("Hướng dẫn đá chân sang ngang khi có điểm vịn", "side-leg-support:steps"),
    ("What is the form for a wall push up?", "wall-push-up:steps"),
    ("Tập cuốn tạ tay kiểu búa ra sao?", "hammer-curl:steps"),
)


# nnkienn: in ba chỉ số retrieval cho tập một nhãn nguồn đúng mỗi câu
def print_metrics(name: str, results: list[list[str]], times: list[float]) -> None:
    ranks = [
        hits.index(expected) + 1 if expected in hits else 0
        for hits, (_, expected) in zip(results, GOLDEN_V1, strict=True)
    ]
    size = len(ranks)
    hit_rate = sum(rank > 0 for rank in ranks) / size
    mrr = sum(1 / rank for rank in ranks if rank) / size
    ndcg = sum(1 / log2(rank + 1) for rank in ranks if rank) / size
    print(f"{name:<15} {hit_rate:>6.3f}  {mrr:>6.3f}  {ndcg:>6.3f}  {median(times):>8.0f}")


# nnkienn: đo BM25, hybrid RRF và cross-encoder trên cùng tập nhãn đã cố định
async def main() -> None:
    settings = get_settings()
    if not settings.llm_local_base_url:
        raise SystemExit("Cần cấu hình Ollama local để chạy bộ đo retrieval.")
    corpus = guide_passages(load_catalog(FIXTURE_DIRECTORY / "exercises.json"))
    corpus_ids = {passage.id for passage in corpus}
    assert all(expected in corpus_ids for _, expected in GOLDEN_V1)
    print(f"golden-v1 | {len(GOLDEN_V1)} câu | {len(corpus)} đoạn")
    print(f"{'Pipeline':<15} {'Hit@5':>6}  {'MRR@5':>6}  {'NDCG@5':>6}  {'p50 (ms)':>8}")
    async with (
        httpx.AsyncClient(
            base_url=str(settings.llm_local_base_url), trust_env=False, timeout=20,
        ) as client,
        httpx.AsyncClient(
            base_url=str(settings.llm_rerank_url), trust_env=False,
            timeout=6,
        ) as rerank_http,
    ):
        embedder = OpenAICompatibleEmbedder(client, settings.llm_embedding_model)
        retriever = ExerciseRetriever(embedder)
        await retriever.search(GOLDEN_V1[0][0], corpus, None, strict_models=True)
        stages = ["BM25", "Hybrid RRF"]
        if settings.llm_rerank_url:
            stages.append("RRF + rerank")
        for stage in stages:
            if stage == "RRF + rerank":
                retriever.reranker = LocalReranker(rerank_http)
            results = []
            times = []
            for question, _ in GOLDEN_V1:
                started = perf_counter()
                results.append(
                    bm25(question, list(corpus))[:5] if stage == "BM25" else [
                        p.id for p in (
                            await retriever.search(question, corpus, None, strict_models=True)
                        )[:5]
                    ]
                )
                times.append((perf_counter() - started) * 1000)
            print_metrics(stage, results, times)


if __name__ == "__main__":
    asyncio.run(main())
