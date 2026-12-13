from dataclasses import dataclass
from typing import Protocol


# nnkienn: báo dịch vụ model không trả được nội dung trong phiên hiện tại
class LLMUnavailable(Exception):
    pass


# nnkienn: phân biệt hết lượt nhà cung cấp với lỗi kết nối
class LLMQuotaExceeded(LLMUnavailable):
    pass


# nnkienn: gọi model qua hợp đồng JSON độc lập với giao thức HTTP
class LLMClient(Protocol):
    async def complete_json(
        self, system: str, prompt: str, *, schema: dict | None = None,
    ) -> str: ...


# nnkienn: một lời gọi công cụ model xin chạy; tham số là chuỗi JSON chưa kiểm
@dataclass(frozen=True)
class ToolRequest:
    id: str
    name: str
    arguments: str


# nnkienn: lượt trả của model: hoặc lời văn, hoặc danh sách công cụ cần chạy
@dataclass(frozen=True)
class ToolReply:
    text: str | None
    tool_calls: tuple[ToolRequest, ...] = ()


# nnkienn: model gọi công cụ theo chuẩn tool calling tương thích OpenAI
class ToolLLM(Protocol):
    async def complete_tools(self, messages: list[dict], tools: list[dict]) -> ToolReply: ...


# nnkienn: gọi model ảnh với JPEG đã loại metadata
class VisionClient(Protocol):
    async def complete_json(
        self, system: str, prompt: str, *, image: bytes, schema: dict | None = None,
    ) -> str: ...


# nnkienn: tách model embedding khỏi bộ truy xuất
class Embedder(Protocol):
    async def embed(self, texts: list[str]) -> list[list[float]]: ...


# nnkienn: chấm mức liên quan của từng cặp câu hỏi và nguồn
class Reranker(Protocol):
    async def score(self, question: str, documents: list[str]) -> list[float]: ...
