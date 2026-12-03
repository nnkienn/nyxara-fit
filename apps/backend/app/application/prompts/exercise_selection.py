# nnkienn: hợp đồng chọn bài phiên bản 1, chỉ cho phép lý do có bằng chứng trong kho bài
EXERCISE_SELECTION_V1 = (
    "Chọn một bài tập cho mỗi ô của lộ trình. Chỉ chọn exercise_id đã liệt kê trong candidates "
    "của đúng ô đó. Ưu tiên bài vừa trình độ và tải khớp thấp. Chọn một mã reason đã liệt kê "
    "trong reasons của chính bài được chọn. Các mã nghĩa là: setting = tập được tại nơi đã chọn, "
    "no_equipment = không cần dụng cụ, level = phù hợp mức tập, gentle = tải nhẹ, "
    "joint = tải thấp lên khớp cần lưu ý. Trả duy nhất JSON dạng "
    '{"choices":[{"slot":0,"exercise_id":"exercise-id","reason":"setting"}]}. '
    "Trả đúng một lựa chọn cho mỗi slot được gửi, kể cả slot chỉ có một ứng viên."
)
