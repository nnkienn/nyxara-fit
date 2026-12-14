from math import ceil
from statistics import mean, median

Scores = dict[str, float | None]


# nnkienn: mẫu số rỗng luôn là chưa đo
def ratio(hits: int, total: int) -> float | None:
    return hits / total if total else None


# nnkienn: hạng gần nhất không ngoại suy quá mẫu lớn nhất trên tập nhỏ
def percentile(values: list[float], p: float) -> float | None:
    return sorted(values)[ceil(p * len(values)) - 1] if values else None


# nnkienn: giữ đáp án bằng 0 trong sai số tuyệt đối và báo riêng mẫu số của sai số tương đối
def errors(pairs: list[tuple[float | None, float | None]]) -> Scores:
    valid = [(y, x) for y, x in pairs if y is not None and x is not None]
    delta = [x - y for y, x in valid]
    ape = [100 * abs(x - y) / y for y, x in valid if y > 0]
    total = sum(y for y, _ in valid)
    return {
        "n": len(valid), "missing": len(pairs) - len(valid),
        "unlabeled": sum(y is None for y, _ in pairs),
        "missing_prediction": sum(y is not None and x is None for y, x in pairs),
        "zero_reference": sum(y == 0 for y, _ in pairs), "ape_n": len(ape),
        "mae": mean(map(abs, delta)) if valid else None,
        "bias": mean(delta) if valid else None,
        "mdape_pct": median(ape) if ape else None,
        "p90_ape_pct": percentile(ape, .90),
        "wape_pct": 100 * sum(map(abs, delta)) / total if total else None,
        "over_100_pct": sum(value > 100 for value in ape),
    }


# nnkienn: so sánh các chỉ số của cùng tập theo từng cột model
def table(columns: dict[str, Scores]) -> str:
    header = "| Chỉ số | " + " | ".join(label.replace("|", "\\|") for label in columns) + " |"
    rows = [header, "|---|" + "---:|" * len(columns)]
    for metric in dict.fromkeys(key for row in columns.values() for key in row):
        values = [row.get(metric) for row in columns.values()]
        rows.append(f"| {metric} | " + " | ".join(
            "N/A" if x is None else f"{x:.6g}" for x in values
        ) + " |")
    return "\n".join(rows)
