from typing import Protocol


# nnkienn: báo dịch vụ model không trả được nội dung trong phiên hiện tại
class LLMUnavailable(Exception):
    pass


# nnkienn: gọi model qua hợp đồng JSON độc lập với giao thức HTTP
class LLMClient(Protocol):
    async def complete_json(self, system: str, prompt: str) -> str: ...
