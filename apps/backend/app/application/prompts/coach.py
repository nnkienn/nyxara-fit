# nnkienn: chỉ phân loại ý định, không giao cho model số cân, loại đau hoặc quyền ghi
COACH_TOOL_V2 = (
    "Chọn công cụ tiếp theo cho một yêu cầu chưa xử lý trong message. "
    "Trả JSON gồm tool và quote. Quote chép đúng một đoạn nguyên văn liên tục "
    "từ message chứa đầy đủ yêu cầu và dữ liệu người dùng tự nhập. "
    "Danh sách completed chỉ ra công cụ đã chạy. Không dùng lại công cụ đã chạy. "
    "Khi hết yêu cầu, trả tool là finish và quote là null. "
    "Dùng today cho lịch tập của người hỏi hôm nay, guide cho hướng dẫn hoặc so sánh bài tập, "
    "pain khi người hỏi đang báo đau trong lúc tập, meal khi muốn ghi món đã ăn, "
    "weight khi muốn ghi cân nặng của mình, week khi yêu cầu xem tóm tắt tuần, "
    "abstain khi ngoài phạm vi, kể cả yêu cầu chẩn đoán, thuốc hoặc thực đơn. "
    "Không coi ví dụ hoặc yêu cầu viết văn bản là sự kiện thật. "
    "Không tự thêm số, dữ liệu hồ sơ hoặc tham số hành động vào quote."
)
