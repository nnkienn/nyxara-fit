from collections import defaultdict
from threading import Lock

# nnkienn: đo số lượt và tổng thời gian theo các nhãn cố định, không lưu câu hỏi
_observations: dict[tuple[str, str], tuple[int, float]] = defaultdict(lambda: (0, 0.0))
_lock = Lock()


# nnkienn: cập nhật metric nguyên tử trong tiến trình API
def observe(operation: str, outcome: str, seconds: float) -> None:
    with _lock:
        count, duration = _observations[operation, outcome]
        _observations[operation, outcome] = (count + 1, duration + seconds)


# nnkienn: xuất định dạng Prometheus cho trang quản trị
def prometheus_text() -> str:
    lines = [
        "# TYPE fit_ai_requests_total counter",
        "# TYPE fit_ai_request_duration_seconds summary",
    ]
    with _lock:
        observations = sorted(_observations.items())
    for (operation, outcome), (count, duration) in observations:
        labels = f'operation="{operation}",outcome="{outcome}"'
        lines.extend((
            f"fit_ai_requests_total{{{labels}}} {count}",
            f"fit_ai_request_duration_seconds_count{{{labels}}} {count}",
            f"fit_ai_request_duration_seconds_sum{{{labels}}} {duration:.6f}",
        ))
    return "\n".join(lines) + "\n"
