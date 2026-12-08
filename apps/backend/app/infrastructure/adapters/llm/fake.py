# nnkienn: phát phản hồi theo kịch bản và giữ đầu vào để kiểm thử
import json
from collections.abc import Callable
from dataclasses import dataclass

from app.domain.ports.llm import LLMUnavailable, ToolReply


# nnkienn: lưu lời nhắc và ảnh đúng như model nhận
@dataclass(frozen=True)
class LLMCall:
    system: str
    prompt: str
    image: bytes | None


# nnkienn: mô phỏng cùng hợp đồng cho model văn bản và model ảnh
class FakeLLM:
    # nnkienn: nhận phản hồi cố định, phản hồi theo đầu vào hoặc lỗi cho từng lượt
    def __init__(
        self, *responses: str | ToolReply | Callable[[LLMCall], str | ToolReply] | LLMUnavailable,
    ) -> None:
        self.responses = iter(responses)
        self.calls: list[LLMCall] = []

    # nnkienn: ghi cả lượt lỗi và phát hiện lời gọi ngoài kịch bản
    async def complete_json(
        self, system: str, prompt: str, *, image: bytes | None = None, schema: dict | None = None,
    ) -> str:
        call = LLMCall(system, prompt, image)
        self.calls.append(call)
        response = next(self.responses, None)
        if response is None:
            raise AssertionError("Model giả được gọi ngoài kịch bản.")
        if isinstance(response, LLMUnavailable):
            raise response
        return response(call) if callable(response) else response

    # nnkienn: lượt tool calling giả; prompt ghi lại các tin sau system để test kiểm
    async def complete_tools(self, messages: list[dict], tools: list[dict]) -> ToolReply:
        call = LLMCall(messages[0]["content"], json.dumps(messages[1:], ensure_ascii=False), None)
        self.calls.append(call)
        response = next(self.responses, None)
        if response is None:
            raise AssertionError("Model giả được gọi ngoài kịch bản.")
        if isinstance(response, LLMUnavailable):
            raise response
        return response(call) if callable(response) else response
