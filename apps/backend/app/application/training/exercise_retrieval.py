import asyncio
from collections import Counter, defaultdict
from dataclasses import dataclass
from math import log, sqrt

from app.application.ai_calls import attempt
from app.domain.ports.llm import Embedder, LLMUnavailable, Reranker
from app.domain.text import terms
from app.domain.training.catalog import CatalogExercise


# nnkienn: đoạn trong kho hướng dẫn có khóa, bài và mục để dẫn nguồn
@dataclass(frozen=True)
class Passage:
    id: str
    exercise_id: str
    title: str
    section: str
    text: str


# nnkienn: giữ nguyên từng mục hoàn chỉnh của bài làm đơn vị tìm kiếm
def guide_passages(catalog: list[CatalogExercise]) -> tuple[Passage, ...]:
    return tuple(
        Passage(f"{entry.exercise.id}:{section}", entry.exercise.id, entry.exercise.name_vi,
                section, text)
        for entry in catalog
        for section, text in (
            ("steps", " ".join(entry.guide.steps)),
            ("mistake", entry.guide.common_mistake),
        )
        if text.strip()
    )


# nnkienn: xếp theo BM25 trên cùng tập nguồn đủ điều kiện
def bm25(question: str, passages: list[Passage]) -> list[str]:
    if not passages:
        return []
    tokens = {
        p.id: Counter(terms(f"{p.title} {p.text}")) for p in passages
    }
    average_length = max(1, sum(sum(counts.values()) for counts in tokens.values()) / len(tokens))
    query = set(terms(question))
    frequency = Counter(term for counts in tokens.values() for term in query if term in counts)
    scored = {}
    for passage_id, counts in tokens.items():
        norm = 1.2 * (0.25 + 0.75 * sum(counts.values()) / average_length)
        scored[passage_id] = sum(
            log(1 + (len(tokens) - frequency[term] + 0.5) / (frequency[term] + 0.5))
            * counts[term] * 2.2 / (counts[term] + norm)
            for term in query & counts.keys()
        )
    return sorted((key for key in scored if scored[key] > 0), key=lambda key: (-scored[key], key))


# nnkienn: gộp thứ hạng dense và BM25 bằng RRF, rank bắt đầu từ một
def reciprocal_rank_fusion(*rankings: list[str]) -> list[str]:
    scores: dict[str, float] = defaultdict(float)
    for ranking in rankings:
        for rank, key in enumerate(dict.fromkeys(ranking), 1):
            scores[key] += 1 / (60 + rank)
    return sorted(scores, key=lambda key: (-scores[key], key))


# nnkienn: chuẩn hóa vector một lần để truy vấn bằng tích vô hướng
def unit_vector(vector: list[float]) -> list[float]:
    norm = sqrt(sum(value * value for value in vector))
    if not norm:
        raise LLMUnavailable
    return [value / norm for value in vector]


# nnkienn: lưu vector kho nhỏ trong bộ nhớ và nạp lại khi hướng dẫn thay đổi
class ExerciseRetriever:
    # nnkienn: cấu hình các model retrieval cho một bản chạy backend
    def __init__(self, embedder: Embedder | None, reranker: Reranker | None = None) -> None:
        self.embedder = embedder
        self.reranker = reranker
        self.lock = asyncio.Lock()
        self.indexed: tuple[Passage, ...] | None = None
        self.vectors: dict[str, list[float]] = {}

    # nnkienn: gom embedding theo lô, thay index nguyên tử sau khi hoàn thành
    async def _index(
        self, passages: tuple[Passage, ...], embedder: Embedder,
    ) -> dict[str, list[float]]:
        async with self.lock:
            if passages != self.indexed:
                vectors = []
                for start in range(0, len(passages), 32):
                    with attempt("guide_index", "embedding", embedder):
                        vectors.extend(await embedder.embed([
                            f"{p.title}: {p.text}" for p in passages[start:start + 32]
                        ]))
                self.vectors = {
                    p.id: unit_vector(vector) for p, vector in zip(passages, vectors, strict=True)
                }
                self.indexed = passages
            return self.vectors

    # nnkienn: lọc nguồn theo mã bài ở cả hai nhánh trước khi gộp hạng
    async def search(
        self, question: str, passages: tuple[Passage, ...], exercise_id: str | None,
        *, strict_models: bool = False,
    ) -> list[Passage]:
        allowed = {p.id: p for p in passages if exercise_id is None or p.exercise_id == exercise_id}
        if not allowed:
            return []
        lexical = bm25(question, list(allowed.values()))
        dense = []
        if self.embedder is not None:
            try:
                async with asyncio.timeout(14):
                    index = await self._index(passages, self.embedder)
                    with attempt("guide", "embedding", self.embedder):
                        query = unit_vector((await self.embedder.embed([question]))[0])
                    scores = {
                        key: sum(a * b for a, b in zip(query, index[key], strict=True))
                        for key in allowed
                    }
                    dense = sorted(scores, key=lambda key: (-scores[key], key))
            except (LLMUnavailable, TimeoutError, ValueError):
                if strict_models:
                    raise
        candidates = [allowed[key] for key in reciprocal_rank_fusion(lexical[:14], dense[:14])[:14]]
        if self.reranker is not None and len(candidates) > 1:
            try:
                with attempt("guide", "rerank", self.reranker):
                    scores = await self.reranker.score(
                        question, [f"{p.title}: {p.text}" for p in candidates]
                    )
            except LLMUnavailable:
                if strict_models:
                    raise
                return candidates
            return [
                passage for passage, _ in sorted(
                    zip(candidates, scores, strict=True), key=lambda item: item[1], reverse=True
                )
            ]
        return candidates
