from app.domain.health import ScreeningAnswers, ScreeningResult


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
