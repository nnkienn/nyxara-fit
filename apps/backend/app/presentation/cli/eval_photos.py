"""Nhập nhãn E6 hoặc tập con RGB Nutrition5k, giữ nguyên ảnh ngoài Git."""
import argparse
import csv
import json
from collections import Counter
from dataclasses import dataclass, field
from hashlib import sha256
from itertools import permutations
from pathlib import Path
from statistics import median
from tempfile import NamedTemporaryFile
from time import perf_counter
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator

from app.application.nutrition.meals import DishSelection, MealService
from app.config import FIXTURE_DIRECTORY
from app.domain.auth.accounts import Actor
from app.domain.errors import DomainError
from app.domain.nutrition.estimates import CalorieRange
from app.domain.nutrition.meals import FoodLabel, meal_item
from app.domain.ports.llm import LLMUnavailable, VisionClient
from app.presentation.api.photo_upload import MAX_IMAGE_BYTES, clean_photo
from app.presentation.cli.eval_metrics import Scores, errors, percentile, ratio


# nnkienn: một dòng cho một bữa độc lập, đáp án không gửi kèm ảnh
class PhotoCase(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, hide_input_in_errors=True)
    image: str
    group: Literal["single", "multi", "other", "hard", "negative", "nutrition5k"]
    grams: float | None = Field(default=None, ge=0)
    kcal: float | None = Field(default=None, ge=0)
    negative_kind: Literal["non_food", "menu", "blurred", "instruction"] | None = None
    dishes: list[str] = Field(default_factory=list, max_length=5)
    options: list[list[str]] | None = None
    confirmed: list[DishSelection] = Field(default_factory=list, max_length=5)
    digest: str = ""

    # nnkienn: kiểm cùng hợp đồng khi nhập CSV và khi đọc lại manifest
    @model_validator(mode="after")
    def validate_labels(self):
        if self.group == "nutrition5k":
            if self.grams is None or self.kcal is None or self.dishes or self.confirmed:
                raise ValueError("Thiếu hoặc sai nhãn Nutrition5k.")
        elif self.group == "negative":
            if self.dishes or self.confirmed or self.grams is not None or self.kcal is not None:
                raise ValueError("Ảnh âm không có món hay đáp án số.")
        elif not self.grams or not self.dishes:
            raise ValueError("Thiếu nhãn E6.")
        if self.negative_kind and self.group != "negative":
            raise ValueError("Chỉ ảnh âm có phân loại âm.")
        if self.group == "single" and (len(self.dishes) != 1 or "other" in self.dishes):
            raise ValueError("Cần đúng một món trong kho.")
        if self.group == "multi" and len(self.dishes) < 2:
            raise ValueError("Cần ít nhất hai món.")
        if self.group == "other" and "other" not in self.dishes:
            raise ValueError("Thiếu món ngoài kho.")
        if self.options is not None and len(self.options) != len(self.dishes):
            raise ValueError("Thiếu nhãn tuỳ chọn.")
        if self.confirmed and (
            [item.dish_id for item in self.confirmed] != self.dishes
            or any(item.dish_id == "other" and item.grams is None for item in self.confirmed)
        ):
            raise ValueError("Chỉnh sửa phải khớp thứ tự món cân và có gram cho món ngoài kho.")
        return self


# nnkienn: chặn tệp ngoài tập đo và dữ liệu riêng ngay trước mỗi lần đọc
def dataset_file(root: Path, relative: str) -> Path:
    path = (root / relative).resolve()
    private = FIXTURE_DIRECTORY.with_name("private").resolve()
    if not path.is_relative_to(root.resolve()) or path.is_relative_to(private):
        raise ValueError("Đường dẫn nằm ngoài tập đo.")
    return path


# nnkienn: chỉ đọc ảnh bên trong thư mục manifest, áp giới hạn giống API
def photo_bytes(root: Path, case: PhotoCase) -> bytes:
    path = dataset_file(root, case.image)
    if not path.is_file() or path.stat().st_size > MAX_IMAGE_BYTES:
        raise ValueError("Đường dẫn hoặc dung lượng ảnh không hợp lệ.")
    data = path.read_bytes()
    checksum = sha256(data).hexdigest()
    if case.digest and case.digest != checksum:
        raise ValueError("Ảnh đã thay đổi sau khi nhập.")
    case.digest = checksum
    return clean_photo(data, {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG",
                              ".webp": "WEBP"}[path.suffix.lower()])


# nnkienn: lấy đúng giao hai split test, đối chiếu nhãn gốc theo mã đĩa
def nutrition_cases(root: Path) -> list[PhotoCase]:
    keys = set(dataset_file(root, "dish_ids/splits/rgb_test_ids.txt").read_text().split()) & set(
        dataset_file(root, "dish_ids/splits/depth_test_ids.txt").read_text().split()
    )
    labels = {}
    for cafe in (1, 2):
        with dataset_file(root, f"metadata/dish_metadata_cafe{cafe}.csv").open() as source:
            for row in csv.reader(source):
                if row[0] in keys:
                    labels[row[0]] = (float(row[1]), float(row[2]))
    cases = []
    folder = dataset_file(root, "imagery/realsense_overhead")
    for path in sorted(folder.glob("dish_*/rgb.png")):
        key = path.parent.name
        if key in keys:
            kcal, grams = labels[key]
            cases.append(PhotoCase(image=str(path.relative_to(root)), group="nutrition5k",
                                   grams=grams, kcal=kcal))
    return cases


# nnkienn: nhập E6 từ CSV cùng thư mục, kiểm nhãn, món và ảnh trùng trước khi ghi
def import_cases(root: Path, nutrition: bool) -> int:
    if nutrition:
        cases = nutrition_cases(root)
    else:
        cases = []
        with dataset_file(root, "e6.csv").open(encoding="utf-8-sig", newline="") as source:
            for row in csv.DictReader(source):
                case = PhotoCase(
                    image=row["image"], group=row["group"], grams=row["grams"] or None,
                    kcal=row["kcal"] or None, dishes=row["dishes"].split(),
                    negative_kind=row.get("negative_kind") or None,
                    options=json.loads(row.get("options") or "null"),
                    confirmed=json.loads(row.get("confirmed") or "[]"),
                )
                if case.group == "nutrition5k":
                    raise ValueError("Sai nhóm ảnh.")
                cases.append(case)
    for case in cases:
        photo_bytes(root, case)
    if not cases or len({c.digest for c in cases}) != len(cases):
        raise ValueError("Tập rỗng hoặc trùng ảnh.")
    with NamedTemporaryFile(dir=root) as output:
        output.write(TypeAdapter(list[PhotoCase]).dump_json(cases, indent=2))
        output.flush()
        (root / "manifest.json").hardlink_to(output.name)
    return len(cases)


# nnkienn: ghép một-một kể cả khi thứ tự dự đoán khác thứ tự nhãn
def hits(expected: list[str], choices: list[list[str]]) -> int:
    # Tối đa năm món trên ảnh theo hợp đồng PhotoObservations.
    if not expected or not choices:
        return 0
    head, *rest = expected
    return max([hits(rest, choices)] + [
        1 + hits(rest, choices[:i] + choices[i+1:])
        for i, options in enumerate(choices) if head in options
    ])


# nnkienn: ghép lần chỉnh theo món nhận ra trước rồi theo ứng viên còn lại
def align_corrections(
    choices: list[list[str]], confirmed: list[DishSelection],
) -> tuple[DishSelection, ...]:
    if not confirmed or len(confirmed) != len(choices):
        return ()
    return max(permutations(confirmed), key=lambda order: sum(
        2 if entry.dish_id == keys[0] else int(entry.dish_id in keys)
        for entry, keys in zip(order, choices, strict=True)
    ))


# nnkienn: tách dự đoán khỏi nhãn cân và chỉnh sửa để tránh lộ đáp án
@dataclass
class Prediction:
    ranks: list[list[str]] = field(default_factory=list)
    options: list[tuple[str, tuple[str, ...]]] = field(default_factory=list)
    before: list[tuple[float, int]] = field(default_factory=list)
    after: list[tuple[float, int]] = field(default_factory=list)
    labels: list[FoodLabel] = field(default_factory=list)
    bounds: list[tuple[int, int]] = field(default_factory=list)
    observed_g: list[float] = field(default_factory=list)
    questions: int = 0
    refused: bool = False


# nnkienn: cùng luồng xem trước, đối chiếu món ngoài kho qua USDA, không cộng bữa thiếu món
async def photo_prediction(
    meals: MealService, actor: Actor, image: bytes, vision: VisionClient,
    confirmed: list[DishSelection],
) -> Prediction:
    result = await meals.recognize_photo(actor, image, vision)
    if not result.items:
        return Prediction(refused=True)
    preview = await meals.preview_photo(actor, result)
    prediction = Prediction()
    choices = [[part.choice.dish_id, *part.candidates]
               for part in result.items]
    corrections = align_corrections(choices, confirmed)
    for i, (part, item) in enumerate(zip(result.items, preview.suggestions, strict=True)):
        prediction.ranks.append([part.choice.dish_id, *(dish.id for dish in item.alternatives)])
        prediction.options.append((part.choice.dish_id, tuple(sorted(part.choice.options))))
        prediction.questions += bool(item.photo.question)
        if part.choice.dish_id == "other":
            label = await meals.quote_photo(actor, part, vision)
            if part.observation.quantity and part.observation.ingredients:
                prediction.observed_g.append(
                    sum(p.grams for p in part.observation.ingredients) * part.observation.quantity
                )
            if label and part.observation.quantity:
                grams = meals.photo_estimate_amount(part, label, None)
                estimate = meal_item(label, grams)
                prediction.before.append((grams, estimate.calories))
                prediction.labels.append(label)
                bounds = estimate.estimate_error
                if bounds and bounds.min_kcal is not None and bounds.max_kcal is not None:
                    prediction.bounds.append((bounds.min_kcal, bounds.max_kcal))
            if label and corrections and corrections[i].dish_id == "other":
                grams = meals.photo_estimate_amount(part, label, corrections[i].grams)
                prediction.after.append((grams, meal_item(label, grams).calories))
        elif item.amount_g is not None and item.calories is not None:
            prediction.before.append((item.amount_g, item.calories))
            prediction.labels.append(item.food)
            prediction.observed_g.append(item.amount_g)
            if isinstance(bounds := item.photo.range, CalorieRange):
                prediction.bounds.append((bounds.min_kcal, bounds.max_kcal))
        if corrections and corrections[i].dish_id in part.candidates:
            revised = await meals.revise_photo(actor, part, corrections[i])
            prediction.after.append((revised.amount_g, revised.calories))
    return prediction


# nnkienn: tính theo bữa, báo mẫu thiếu, ca âm và chất lượng xếp hạng riêng
async def evaluate_photos(
    manifest: Path, meals: MealService, actor: Actor, vision: VisionClient, *, public: bool,
) -> Scores:
    cases = TypeAdapter(list[PhotoCase]).validate_json(
        dataset_file(manifest.parent, manifest.name).read_bytes()
    )
    if not cases or len({c.digest for c in cases}) != len(cases):
        raise ValueError("Manifest trống hoặc trùng ảnh.")
    groups = Counter(c.group for c in cases)
    known = other = first = top3 = found_other = rejected = valid = questions = failed = 0
    multi_tp = multi_n = duplicates = options_ok = options_n = 0
    fixed_mass, observed, range_widths = [], [], []
    covered = after_labels = 0
    pairs = {key: [] for key in ("g", "kcal", "confirmed_g", "confirmed_kcal")}
    times = []
    for case in cases:
        if (case.group == "nutrition5k") != public or not case.digest:
            raise ValueError("Sai loại manifest.")
        if set(case.dishes) - meals.dishes.keys() - {"other"}:
            raise ValueError("Mã món chưa có trong kho.")
        image = photo_bytes(manifest.parent, case)
        start = perf_counter()
        try:
            prediction = await photo_prediction(
                meals, actor, image, vision, case.confirmed,
            )
            questions += prediction.questions
        except (DomainError, LLMUnavailable, TimeoutError):
            prediction = Prediction()
            failed += 1
        times.append((perf_counter() - start) * 1000)
        if case.group == "negative":
            rejected += prediction.refused
            continue
        ranks = prediction.ranks
        before, after = prediction.before, prediction.after
        predicted = Counter(r[0] for r in ranks)
        if case.group == "multi":
            multi_tp += (Counter(case.dishes) & predicted).total()
            multi_n += len(case.dishes) + len(ranks)
        if not public:
            duplicates += sum(max(0, count - max(1, case.dishes.count(key)))
                              for key, count in predicted.items())
        if case.options is not None:
            expected = Counter((key, tuple(sorted(options))) for key, options in zip(
                case.dishes, case.options, strict=True
            ))
            options_ok += (expected & Counter(prediction.options)).total()
            options_n += expected.total()
        targets = [key for key in case.dishes if key != "other"]
        known += len(targets)
        other += case.dishes.count("other")
        found_other += min(case.dishes.count("other"), sum(r[0] == "other" for r in ranks))
        first += hits(targets, [r[:1] for r in ranks])
        top3 += hits(targets, ranks)
        complete = bool(ranks) and (public or len(ranks) == len(case.dishes))
        valid += complete and len(before) == len(ranks)
        if complete and len(prediction.bounds) == len(ranks) and case.kcal is not None:
            low = sum(a for a, _ in prediction.bounds)
            high = sum(b for _, b in prediction.bounds)
            range_widths.append(high - low)
            covered += low <= case.kcal <= high
        if public and case.grams:
            observed.append((case.grams, sum(prediction.observed_g)
                             if complete and len(prediction.observed_g) == len(ranks) else None))
            # Cô lập sai số mật độ khi đã biết tổng gram, giữ tỷ lệ giữa các món dự đoán.
            weight = sum(g for g, _ in before)
            fixed = sum(
                meal_item(label, grams * case.grams / weight).calories
                for label, (grams, _) in zip(prediction.labels, before, strict=True)
            ) if weight and len(before) == len(ranks) else None
            fixed_mass.append((case.kcal, fixed))
        after_labels += bool(case.confirmed and case.kcal is not None)
        for prefix, portions in (("", before), ("confirmed_", after)):
            if prefix and not case.confirmed:
                continue
            full = complete and len(portions) == len(ranks)
            for j, (name, expected) in enumerate((("g", case.grams), ("kcal", case.kcal))):
                value = sum(part[j] for part in portions) if full else None
                pairs[prefix + name].append((expected, value))
    n = len(cases) - groups["negative"]
    scores = {
        "n": n, "known": known, "top1": ratio(first, known), "top3": ratio(top3, known),
        "other_n": other, "other_recall": ratio(found_other, other), "valid": ratio(valid, n),
        "negative_n": groups["negative"], "refusal": ratio(rejected, groups["negative"]),
        "errors": failed, "questions": questions, "p50_ms": median(times),
        "p95_ms": percentile(times, .95),
        "range_n": len(range_widths), "range_coverage": ratio(covered, len(range_widths)),
        "range_width_kcal": median(range_widths) if range_widths else None,
    }
    if public:
        pairs["known_mass_kcal"] = fixed_mass
        pairs["observed_g"] = observed
    else:
        scores.update(multi_f1=ratio(2 * multi_tp, multi_n), options_n=options_n,
                      options_accuracy=ratio(options_ok, options_n), duplicates=duplicates)
        scores.update({f"{key}_n": count for key, count in groups.items()})
        negative_kinds = {case.negative_kind for case in cases if case.group == "negative"}
        scores["after_labels"] = after_labels
        scores["complete_set"] = int(
            {"non_food", "menu", "blurred", "instruction"} <= negative_kinds
            and all(groups[key] >= size for key, size in (
                ("single", 40), ("multi", 25), ("other", 20), ("hard", 15),
            ))
        )
    for key, values in pairs.items():
        if values:
            scores.update({f"{key}.{metric}": v for metric, v in errors(values).items()})
    return scores


# nnkienn: lỗi dữ liệu chỉ báo loại, không in nội dung hoặc tên ảnh
def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--nutrition5k", action="store_true")
    args = parser.parse_args()
    try:
        count = import_cases(args.root, args.nutrition5k)
    except (OSError, ValueError, KeyError, DomainError) as error:
        raise SystemExit(f"Không nhập được manifest ({type(error).__name__}).") from None
    print(f"Đã kiểm tra và nhập {count} ảnh.")


if __name__ == "__main__":
    main()
