from typing import Protocol


# nnkienn: báo dịch vụ model không trả được nội dung trong phiên hiện tại
class LLMUnavailable(Exception):
    pass


# nnkienn: gọi model qua hợp đồng JSON độc lập với giao thức HTTP
class LLMClient(Protocol):
    async def complete_json(self, system: str, prompt: str) -> str: ...


# nnkienn: gọi model ảnh với JPEG đã loại metadata
class VisionClient(Protocol):
    async def complete_json(self, system: str, prompt: str, *, image: bytes) -> str: ...


# nnkienn: tách model embedding khỏi bộ truy xuất
class Embedder(Protocol):
    async def embed(self, texts: list[str]) -> list[list[float]]: ...


# nnkienn: chấm mức liên quan của từng cặp câu hỏi và nguồn
class Reranker(Protocol):
    async def score(self, question: str, documents: list[str]) -> list[float]: ...
