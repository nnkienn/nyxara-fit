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
    steps_en: tuple[str, ...] = ()
    common_mistake_en: str | None = None


# nnkienn: bảng dịch chuẩn các câu giải thích chọn bài do backend sinh
EXPLANATIONS_EN: dict[str, str] = {
    "Bài này có thể tập tại nhà.": "Can be done at home.",
    "Bài này phù hợp với buổi tập ở phòng gym.": "Fits a gym workout.",
    "Bài này có thể tập ngoài trời với dụng cụ bạn đã chọn.": (
        "Can be done outdoors with your selected equipment."
    ),
    "Bài này phù hợp với dụng cụ bạn đã chọn.": "Matches your selected equipment.",
    "Bài này không cần dụng cụ.": "Requires no equipment.",
    "Mức độ của bài này phù hợp với trình độ bạn đã chọn.": "Matches your selected level.",
    "Đây là bài nhẹ trong nhóm bài phù hợp với kết quả sàng lọc.": (
        "A gentle option suited to your screening result."
    ),
    "Bài này có tải thấp lên các khớp bạn đã đánh dấu cần lưu ý.": (
        "Low load on the joints you flagged."
    ),
    "Bài nhẹ phù hợp với kết quả sàng lọc và dụng cụ bạn có.": (
        "A gentle exercise suited to your screening result and equipment."
    ),
    "Bài phù hợp với nơi tập, dụng cụ và mức tập bạn đã chọn.": (
        "Matches your training spot, equipment, and level."
    ),
    "Bài thay thế cùng nhóm động tác, phù hợp hồ sơ và dụng cụ bạn đã chọn.": (
        "Alternative in the same movement pattern matching your profile and equipment."
    ),
    "Bài thay thế có mức tải thấp lên vùng vừa báo đau theo kho bài tập.": (
        "Alternative with lower load on the area where you reported pain."
    ),
    "Bài bạn tự thêm, đã lọc theo hồ sơ, sàng lọc và dụng cụ.": (
        "Added by you, filtered for your profile, screening, and equipment."
    ),
    "Chưa có bài phù hợp cho phần này.": (
        "No matching exercise in the catalog for this slot yet."
    ),
    "Chưa có bài phù hợp trong kho cho nhóm chuyển động này.": (
        "No matching exercise in the catalog for this slot yet."
    ),
}


# nnkienn: ánh xạ câu giải thích tiếng Việt sang tiếng Anh ngay tại domain backend
def translate_explanation(text: str) -> str:
    return EXPLANATIONS_EN.get(text, text)


# nnkienn: gắn mô tả kỹ thuật với điều kiện chọn bài của domain
@dataclass(frozen=True)
class CatalogExercise:
    group: ExerciseGroup
    exercise: Exercise
    guide: ExerciseGuide
    met: float | None = None
    met_code: str | None = None
    timed: bool = False
