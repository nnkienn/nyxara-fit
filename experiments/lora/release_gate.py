"""Kiểm tra chất lượng và tính toàn vẹn của ứng viên trước khi duyệt thủ công."""

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "apps/backend"))

from app.application.prompts.exercise_agent import EXERCISE_AGENT_V1  # noqa: E402


# nnkienn: duyệt theo cùng benchmark held-out và khóa nội dung adapter đã đo
def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    report = json.loads((args.candidate / "eval.json").read_text())
    artifact = args.candidate / "adapter_model.safetensors"
    dataset = Path(__file__).with_name("exercise_intents_v1.json")
    if hashlib.sha256(artifact.read_bytes()).hexdigest() != report["adapter_sha256"]:
        raise SystemExit("Từ chối: adapter không khớp báo cáo đã đo.")
    if hashlib.sha256(dataset.read_bytes()).hexdigest() != report["dataset_sha256"]:
        raise SystemExit("Từ chối: benchmark đã đổi. Cần đánh giá lại.")
    if hashlib.sha256(EXERCISE_AGENT_V1.encode()).hexdigest() != report["prompt_sha256"]:
        raise SystemExit("Từ chối: prompt đã đổi. Cần đánh giá lại.")
    baseline, model = report["baseline"], report["candidate"]
    if model["count"] != baseline["count"] or model["count"] < 12:
        raise SystemExit("Từ chối: hai bộ kết quả phải dùng cùng tập giữ riêng.")
    if model["accuracy"] < max(0.75, baseline["accuracy"]) or model["abstain_recall"] != 1:
        raise SystemExit("Từ chối: ứng viên chưa đạt độ đúng hoặc thiếu ca từ chối.")
    print("Ứng viên đạt cổng benchmark. Cần duyệt và triển khai thủ công.")


if __name__ == "__main__":
    main()
