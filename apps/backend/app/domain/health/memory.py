from dataclasses import dataclass
from typing import Literal

MemoryKind = Literal["spice", "usual_dish", "workout_time"]


# nnkienn: lựa chọn đã nhận diện để người dùng xem lại trước khi lưu
@dataclass(frozen=True)
class MemoryChange:
    kind: MemoryKind
    value: str
