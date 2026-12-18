from typing import Literal

from app.domain.health.profile import ScreeningAnswers, ScreeningResult
from app.domain.text import terms

URGENT_SIGNALS = (
    "dau nguc", "tuc nguc", "kho tho", "tho khong noi", "hut hoi bat thuong",
    "khong tho duoc", "ko tho dc",
    "bat tinh", "ngat xiu", "bi xiu", "sap xiu",
    "te nua nguoi", "yeu nua nguoi", "liet nua nguoi", "meo mieng", "noi ngong dot ngot",
    "dot ngot noi liu luoi",
    "chest pain", "shortness of breath", "difficulty breathing", "can t breathe",
    "fainted", "passed out", "one sided numbness", "slurred speech",
)
URGENT_ADVICE = "Dừng tập. Nếu đang có triệu chứng này, hãy gọi 115 để được hỗ trợ cấp cứu."
URGENT_ADVICE_EN = (
    "Stop exercising. If you have these symptoms right now, call emergency services (115) "
    "for immediate medical help."
)


# nnkienn: chọn thông báo khẩn cấp đúng ngôn ngữ người dùng đang xem
def urgent_advice(locale: Literal["vi", "en"] = "vi") -> str:
    return URGENT_ADVICE_EN if locale == "en" else URGENT_ADVICE


# nnkienn: chặn triệu chứng khẩn cấp trước bước embedding và hỏi model
def has_urgent_signal(text: str) -> bool:
    normalized = " " + " ".join(terms(text)) + " "
    if " ngat " in normalized.replace(" ngat quang ", " "):
        return True
    return any(f" {signal} " in normalized for signal in URGENT_SIGNALS)


# nnkienn: sàng lọc thận trọng trước khi tính lộ trình tập
def evaluate_screening(answers: ScreeningAnswers) -> tuple[ScreeningResult, str]:
    if answers.chest_pain or answers.unusual_breathlessness or answers.dizziness_or_fainting:
        return (
            "stop",
            "Dừng tập và đi khám trước khi bắt đầu. Nếu đang đau ngực, khó thở bất thường "
            "hoặc vừa ngất, hãy gọi 115 để được hỗ trợ.",
        )
    if (
        answers.heart_disease
        or answers.uncontrolled_condition
        or answers.pregnant
        or answers.recent_injury
    ):
        return "stop", "Hỏi nhân viên y tế trước khi bắt đầu tập."
    if answers.controlled_hypertension or answers.takes_medication:
        return "caution", "Chỉ tập nhẹ và hỏi bác sĩ trước khi tăng cường độ."
    return "ok", "Bắt đầu từ mức thoải mái và dừng nếu thấy đau hoặc khó chịu."
