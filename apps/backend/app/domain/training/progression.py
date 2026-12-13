from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field


# nnkienn: nhật ký một hiệp tập
@dataclass(frozen=True)
class SetLog:
    reps: int
    weight_kg: float | None
    seconds: Annotated[int | None, Field(exclude_if=lambda n: n is None)] = None
    client_id: Annotated[UUID | None, Field(exclude_if=lambda n: n is None)] = field(
        default=None, compare=False,
    )


# nnkienn: nhật ký của một bài trong buổi tập
@dataclass(frozen=True)
class SessionLog:
    day: date
    sets: tuple[SetLog, ...]
    effort: Literal[1, 2, 3]
    pain: bool


# nnkienn: số hiệp, số lần và mức tạ được giao
@dataclass(frozen=True)
class Prescription:
    sets: int
    rep_min: int
    rep_max: int
    weight_kg: float | None
    weight_step_kg: float
    hold_seconds: Annotated[int | None, Field(exclude_if=lambda n: n is None)] = None


INITIAL_HOLD = Prescription(2, 0, 0, None, 0, hold_seconds=10)


# nnkienn: quyết định cho lần tập kế tiếp
@dataclass(frozen=True)
class LoadDecision:
    action: Literal["increase", "hold", "decrease", "swap"]
    next: Prescription
    reason: str


# nnkienn: hiệp đạt khi đủ số lần ở đúng mức tạ được giao; thiếu kg ở bài có tạ thì chưa tính đạt
def _set_passed(entry: SetLog, current: Prescription) -> bool:
    return entry.reps >= current.rep_max and (
        current.weight_kg is None
        or (entry.weight_kg is not None and entry.weight_kg >= current.weight_kg)
    )


# nnkienn: chỉnh tải từ hai buổi gần nhất theo cuộc tập và thứ tự luật §4.3
def next_load(current: Prescription, history: Sequence[SessionLog]) -> LoadDecision:
    if not history:
        return LoadDecision("hold", current, "Chưa có buổi tập để so sánh.")
    last = history[-1]
    if last.pain:
        return LoadDecision("swap", current, "Bài này đã được báo đau.")
    if current.hold_seconds is not None:
        target = current.hold_seconds
        recent = history[-2:]
        passed = [
            len(session.sets) >= current.sets and session.effort <= 2
            and all(entry.seconds is not None and entry.seconds >= target
                    for entry in session.sets)
            for session in recent
        ]
        if len(recent) == 2 and not recent[0].pain:
            if all(passed) and target < 60:
                return LoadDecision("increase", replace(current, hold_seconds=min(60, target + 5)),
                                    "Bạn đã đủ thời gian ở cả hai buổi gần nhất.")
            if not any(passed) and target > 5:
                return LoadDecision("decrease", replace(current, hold_seconds=max(5, target - 5)),
                                    "Hai buổi gần nhất chưa đạt mức hiện tại.")
        return LoadDecision("hold", current, "Mình giữ thời gian như lần trước nhé.")
    if (
        len(last.sets) >= current.sets and last.effort <= 2
        and all(_set_passed(entry, current) for entry in last.sets)
    ):
        if current.weight_kg is not None:
            weight = Decimal(str(current.weight_kg)) + Decimal(str(current.weight_step_kg))
            return LoadDecision("increase", replace(current, weight_kg=float(weight)),
                                "Bạn đã hoàn thành đủ hiệp và số lần ở mức hiện tại.")
        if current.rep_max + 2 <= 20:
            return LoadDecision("increase", replace(
                current, rep_min=current.rep_min + 2, rep_max=current.rep_max + 2,
            ), "Bạn đã hoàn thành đủ hiệp và số lần ở mức hiện tại.")
        return LoadDecision("hold", current, "Có thể đổi sang biến thể khó hơn.")
    if len(history) >= 2 and all(
        len(session.sets) < current.sets or session.effort == 3
        or any(entry.reps < current.rep_min for entry in session.sets)
        for session in history[-2:]
    ):
        if current.weight_kg is not None:
            weight = Decimal(str(current.weight_kg))
            step = Decimal(str(current.weight_step_kg))
            lowered = (weight * Decimal("0.9") // step) * step
            if 0 < lowered < weight:
                return LoadDecision("decrease", replace(current, weight_kg=float(lowered)),
                                    "Hai buổi gần nhất chưa đạt mức hiện tại.")
        else:
            lowered_min = max(4, current.rep_min - 2)
            lowered_max = max(lowered_min, current.rep_max - 2)
            if lowered_min <= current.rep_min and lowered_max < current.rep_max:
                return LoadDecision("decrease", replace(
                    current, rep_min=lowered_min, rep_max=lowered_max,
                ), "Hai buổi gần nhất chưa đạt mức hiện tại.")
        return LoadDecision("hold", current, "Đã ở mức nhẹ nhất.")
    return LoadDecision("hold", current, "Tiếp tục với mức hiện tại.")
