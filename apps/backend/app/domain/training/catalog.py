from dataclasses import dataclass
from typing import Literal

from app.domain.training.exercises import Exercise

ExerciseGroup = Literal["gym", "home", "gentle"]


# nnkienn: nguồn và giấy phép minh họa bài tập
@dataclass(frozen=True)
class ImageCredit:
    author: str
    source: str
    license_url: str


# nnkienn: nội dung hướng dẫn bài tập đã chuẩn bị trước
@dataclass(frozen=True)
class ExerciseGuide:
    steps: tuple[str, ...]
    common_mistake: str
    image_url: str
    image_credit: ImageCredit | None
    video_url: str | None
    video_verified: bool


# nnkienn: gắn mô tả kỹ thuật với điều kiện chọn bài của domain
@dataclass(frozen=True)
class CatalogExercise:
    group: ExerciseGroup
    exercise: Exercise
    guide: ExerciseGuide
    met: float | None = None
    met_code: str | None = None
    timed: bool = False
