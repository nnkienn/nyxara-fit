import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from app.application.ai_calls import attempt
from app.application.prompts.exercise_selection import EXERCISE_SELECTION_V2
from app.domain.health.profile import HealthProfile, Setting
from app.domain.ports.llm import LLMClient, LLMUnavailable
from app.domain.training.exercises import Exercise, SlotResult, TrainingConstraints

logger = logging.getLogger(__name__)


# nnkienn: diễn giải các lý do đã được backend xác nhận cho từng ứng viên
@dataclass(frozen=True)
class Recommendation:
    exercise: Exercise
    explanation: str


# nnkienn: kiểm tra đúng hình dạng từng lựa chọn của model
class ModelChoice(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    slot: int = Field(ge=0, lt=21)
    exercise_id: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=1, max_length=20)


# nnkienn: giới hạn số lựa chọn bằng số ô tối đa của một tuần
class ModelPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    choices: list[ModelChoice] = Field(max_length=21)


# nnkienn: chỉ cung cấp lý do có thể xác nhận bằng metadata hiện hành
def available_reasons(
    exercise: Exercise, constraints: TrainingConstraints, setting: Setting
) -> dict[str, str]:
    reasons = {
        "setting": {
            "home": "Bài này có thể tập tại nhà.",
            "gym": "Bài này phù hợp với buổi tập ở phòng gym.",
            "park": "Bài này có thể tập ngoài trời với dụng cụ bạn đã chọn.",
            "other": "Bài này phù hợp với dụng cụ bạn đã chọn.",
        }[setting]
    }
    if not exercise.equipment:
        reasons["no_equipment"] = "Bài này không cần dụng cụ."
    if exercise.level == constraints.level:
        reasons["level"] = "Mức độ của bài này phù hợp với trình độ bạn đã chọn."
    if constraints.screening == "caution":
        reasons["gentle"] = "Đây là bài nhẹ trong nhóm bài phù hợp với kết quả sàng lọc."
    if constraints.painful_joints and all(
        exercise.joint_load.get(joint, 0) == 0 for joint in constraints.painful_joints
    ):
        reasons["joint"] = "Bài này có tải thấp lên các khớp bạn đã đánh dấu cần lưu ý."
    return reasons


# nnkienn: xác nhận đúng ô, đúng bài và đúng lý do đã được phép hiện
def validate_choices(
    raw: str, options: dict[int, dict[str, tuple[Exercise, dict[str, str]]]]
) -> dict[int, Recommendation]:
    choices = ModelPlan.model_validate_json(raw).choices
    recommendations: dict[int, Recommendation] = {}
    for choice in choices:
        candidate = options.get(choice.slot, {}).get(choice.exercise_id)
        if candidate is None or choice.slot in recommendations or choice.reason not in candidate[1]:
            raise ValueError("Lựa chọn ngoài danh sách ứng viên.")
        exercise, reasons = candidate
        recommendations[choice.slot] = Recommendation(exercise, reasons[choice.reason])
    if recommendations.keys() != options.keys():
        raise ValueError("Danh sách lựa chọn còn thiếu ô.")
    return recommendations


# nnkienn: gọi model một lần cho cả tuần, thử lại khi trả sai và giữ đường chạy không AI
async def recommend_plan(
    llm: LLMClient | None,
    results: tuple[SlotResult, ...],
    constraints: TrainingConstraints,
    health: HealthProfile,
    backup: Callable[[], Awaitable[LLMClient | None]] | None = None,
) -> dict[int, Recommendation]:
    options = {
        index: {
            exercise.id: (exercise, available_reasons(exercise, constraints, health.setting))
            for exercise in slot.candidates
        }
        for index, slot in enumerate(results)
        if slot.candidates
    }
    if not options:
        return {}
    shared_input = {
            "level": constraints.level,
            "preferences": {
                "goal": health.goal,
                "setting": health.setting,
            },
            "slots": [
                {
                    "slot": index,
                    "candidates": [
                        {
                            "exercise_id": exercise.id,
                            "level": exercise.level,
                            "load": sum(exercise.joint_load.values()),
                            "equipment": sorted(exercise.equipment),
                            "reasons": list(reasons),
                        }
                        for exercise, reasons in candidates.values()
                    ],
                }
                for index, candidates in options.items()
            ],
    }
    local_input = {**shared_input, "preferences": {
        **shared_input["preferences"], "goal_note": health.goal_note,
        "setting_note": health.setting_note,
    }}
    if llm is not None:
        try:
            return await ask_for_plan(llm, local_input, options, timeout=12)
        except (LLMUnavailable, TimeoutError):
            pass
    if backup is not None and (model := await backup()) is not None:
        try:
            return await ask_for_plan(model, shared_input, options, timeout=10)
        except (LLMUnavailable, TimeoutError):
            pass
    logger.info("plan_selection_fallback")
    return {}


# nnkienn: thử lại khi sai hợp đồng và dùng chung bộ kiểm lựa chọn cho cả hai model
async def ask_for_plan(
    llm: LLMClient, payload: dict,
    options: dict[int, dict[str, tuple[Exercise, dict[str, str]]]], *, timeout: int,
) -> dict[int, Recommendation]:
    prompt = json.dumps(payload, separators=(",", ":"))
    async with asyncio.timeout(timeout):
        for index in range(2):
            system = EXERCISE_SELECTION_V2
            if index:
                system += " Kết quả trước chưa hợp lệ. Kiểm tra từng ID và mã lý do."
            try:
                with attempt("plan", "exercise_selection_v2", llm):
                    raw = await llm.complete_json(system, prompt)
                    return validate_choices(raw, options)
            except ValueError:
                continue
    raise LLMUnavailable
