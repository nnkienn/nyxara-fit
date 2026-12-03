import asyncio
import json
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.application.prompts.exercise_agent import EXERCISE_AGENT_V1
from app.domain.ports.llm import LLMClient, LLMUnavailable

ToolName = Literal["today_plan", "compare_guides", "lookup_guide", "abstain"]


# nnkienn: chỉ chấp nhận tên công cụ thuộc danh sách cho phép
class ToolCall(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    tool: ToolName


# nnkienn: điều phối công cụ theo câu hỏi; danh tính luôn lấy từ phiên API
async def select_exercise_tool(
    llm: LLMClient, question: str, exercise_id: str | None
) -> ToolName:
    if exercise_id:
        return "lookup_guide"
    try:
        async with asyncio.timeout(5):
            raw = await llm.complete_json(
                EXERCISE_AGENT_V1, json.dumps({"question": question}, ensure_ascii=False)
            )
        return ToolCall.model_validate_json(raw).tool
    except (ValueError, LLMUnavailable, TimeoutError):
        return "lookup_guide"
