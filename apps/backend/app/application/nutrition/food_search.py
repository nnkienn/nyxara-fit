import asyncio
from contextlib import suppress

from app.application.ai_calls import attempt
from app.application.training.exercise_retrieval import unit_vector
from app.domain.health.safety import has_urgent_signal
from app.domain.ports.llm import Embedder, LLMUnavailable
from app.domain.text import terms

MIN_CANDIDATE_SCORE = 0.58
STRONG_MATCH_SCORE = 0.80


# nnkienn: xếp hạng món theo tên và vector, giữ tên khớp chữ trước gợi ý
class FoodSearch:
    # nnkienn: giữ kho món và vector một lần cho vòng đời backend
    def __init__(
        self, labels: dict[str, tuple[str, ...]], embedder: Embedder | None,
        *, external_embedder: bool = False,
    ) -> None:
        self.labels = labels
        self.normalized = {key: tuple(" ".join(terms(label)) for label in names)
                           for key, names in labels.items()}
        self.vocabulary = {word for names in self.normalized.values()
                           for label in names for word in label.split()}
        self.embedder = embedder
        self.external_embedder = external_embedder
        self.vectors: dict[str, list[list[float]]] = {}
        self.index_task: asyncio.Task[dict[str, list[list[float]]]] | None = None

    # nnkienn: nạp vector kho món cố định một lần, không lưu query người dùng
    async def build_index(self, embedder: Embedder) -> dict[str, list[list[float]]]:
        entries = [(key, label) for key, names in self.labels.items()
                   for label in dict.fromkeys(names)]
        vectors = []
        try:
            async with asyncio.timeout(180):
                for start in range(0, len(entries), 32):
                    with attempt("food_index", "embedding", embedder):
                        vectors.extend(await embedder.embed([
                            label for _, label in entries[start:start + 32]
                        ]))
            indexed: dict[str, list[list[float]]] = {}
            for (key, _), vector in zip(entries, vectors, strict=True):
                indexed.setdefault(key, []).append(unit_vector(vector))
            self.vectors = indexed
        except (LLMUnavailable, TimeoutError, ValueError):
            return {}
        return self.vectors

    # nnkienn: đóng việc nạp kho trước khi hủy kết nối tới model embedding
    async def close(self) -> None:
        if self.index_task is not None:
            self.index_task.cancel()
            with suppress(asyncio.CancelledError):
                await self.index_task

    # nnkienn: dự phòng chỉ được thấy cụm từ đã chuẩn hoá, không nhận câu tự do
    def public_query(self, text: str) -> str | None:
        words = terms(text)
        if words and set(words) <= self.vocabulary and not has_urgent_signal(text):
            return " ".join(words)
        return None

    # nnkienn: khớp chữ sau chuẩn hóa dấu: trùng nguyên tên trước, chứa cụm từ sau
    def lexical(
        self, text: str, *, whole_words: bool = False,
    ) -> tuple[list[str], list[str]]:
        needle = " ".join(terms(text))
        if not needle:
            return [], []
        exact = [key for key, names in self.normalized.items() if needle in names]
        partial = [
            key for key, names in self.normalized.items()
            if key not in exact and any(
                f" {needle} " in f" {name} " if whole_words else needle in name for name in names
            )
        ]
        return exact, partial

    # nnkienn: món gần nghĩa luôn cần người dùng chọn trước khi backend dùng nhãn calo
    async def search(
        self, text: str, limit: int, offset: int = 0, *,
        allow_backup: bool = False, backup_embedder: Embedder | None = None,
    ) -> list[str]:
        keys, _ = await self.ranked(
            text, limit, offset, allow_backup=allow_backup, backup_embedder=backup_embedder,
        )
        return keys

    # nnkienn: khi ghi chữ chỉ khớp trọn từ để “gà” không lấy cả “gạo”
    async def ranked(
        self, text: str, limit: int, offset: int = 0, *,
        allow_backup: bool = False, backup_embedder: Embedder | None = None,
        whole_words: bool = False, within: set[str] | None = None,
    ) -> tuple[list[str], bool]:
        if not terms(text):
            return [], False
        exact, partial = self.lexical(text, whole_words=whole_words)
        if within is not None:
            exact = [key for key in exact if key in within]
            partial = [key for key in partial if key in within]
        matches = exact + partial
        allow = allow_backup and backup_embedder is not None
        if (self.embedder is None or len(matches) >= offset + limit
                or (self.external_embedder and not allow)):
            return matches[offset:offset + limit], bool(exact)
        try:
            async with asyncio.timeout(5):
                vectors = self.vectors
                if not vectors:
                    if self.index_task is None or self.index_task.done():
                        self.index_task = asyncio.create_task(self.build_index(self.embedder))
                    vectors = await asyncio.shield(self.index_task)
                if not vectors:
                    return matches[offset:offset + limit], bool(exact)
                query = await self.embed_query(
                    text, allow_backup=allow, backup_embedder=backup_embedder,
                )
                scores = {
                    key: max(sum(a * b for a, b in zip(query, vector, strict=True))
                             for vector in aliases)
                    for key, aliases in vectors.items()
                    if key not in matches and (within is None or key in within)
                }
        except (LLMUnavailable, TimeoutError, ValueError):
            return matches[offset:offset + limit], bool(exact)
        floor = STRONG_MATCH_SCORE if within is not None and not exact else MIN_CANDIDATE_SCORE
        nearby = (key for key, score in scores.items() if score >= floor)
        matches.extend(sorted(nearby, key=lambda key: (-scores[key], key)))
        best = max(scores.values(), default=0)
        strong = bool(exact) or (not partial and best >= STRONG_MATCH_SCORE)
        return matches[offset:offset + limit], strong

    # nnkienn: dùng cùng chuẩn hóa embedding; gọi ngoài bắt buộc dùng embedder đã gắn quyền hồ sơ
    async def embed_query(
        self, query: str, *, allow_backup: bool = False, backup_embedder: Embedder | None = None,
    ) -> list[float]:
        if self.embedder is None or has_urgent_signal(query):
            raise LLMUnavailable
        if self.external_embedder:
            if not allow_backup or backup_embedder is None:
                raise LLMUnavailable
            embedder = backup_embedder
        else:
            embedder = self.embedder
        with attempt("food_search", "embedding", embedder):
            vectors = await embedder.embed([query])
            if len(vectors) != 1:
                raise LLMUnavailable
            return unit_vector(vectors[0])

    # nnkienn: chọn ba tên món đã duyệt gần nhất, lọc mã đang đo trước khi xếp hạng
    async def nearby_examples(
        self, query: str, keys: set[str], *,
        allow_backup: bool = False, backup_embedder: Embedder | None = None,
    ) -> tuple[str, ...]:
        if not keys:
            return ()
        if self.embedder is None:
            raise LLMUnavailable
        vectors = self.vectors
        if not vectors:
            if self.index_task is None or self.index_task.done():
                self.index_task = asyncio.create_task(self.build_index(self.embedder))
            vectors = await asyncio.shield(self.index_task)
        embedded = await self.embed_query(
            query, allow_backup=allow_backup, backup_embedder=backup_embedder,
        )
        scores = {
            key: max(sum(a * b for a, b in zip(embedded, vector, strict=True))
                     for vector in vectors[key])
            for key in keys if key in vectors
        }
        return tuple(sorted(scores, key=lambda key: (-scores[key], key))[:3])
