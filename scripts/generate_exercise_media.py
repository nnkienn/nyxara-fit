#!/usr/bin/env python3
"""Batch-generate Nyxara Fit 2-frame studio Animated WebP exercise illustrations.

Uses the official Nyxara Fit brand model (crimson-red racerback tank, charcoal leggings,
black sneakers with white soles) from:
  - apps/web/public/images/nyxara-fit-gym-portrait.webp
  - apps/web/public/images/nyxara-fit-gym-workout.webp

Supports:
  - OpenAI Image API (`--provider openai`, env `OPENAI_API_KEY`, default model `gpt-image-1`)
  - Gemini Image API (`--provider gemini`, env `GEMINI_API_KEY`, default model `gemini-2.5-flash-image`)

Zero third-party Python dependencies (stdlib + `ffmpeg`).

Examples:
  # Preview prompts without spending API credits
  python3 scripts/generate_exercise_media.py --source draft --limit 3 --dry-run

  # Generate 5 exercises with OpenAI and assemble Animated WebP
  OPENAI_API_KEY=... python3 scripts/generate_exercise_media.py --source draft --limit 5

  # Generate specific exercises with Gemini
  GEMINI_API_KEY=... python3 scripts/generate_exercise_media.py --provider gemini --source all --ids goblet-squat,lat-pulldown

  # Merge draft exercises whose .webp files are ready into data/fixtures/exercises.json
  python3 scripts/generate_exercise_media.py --merge-draft
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXISTING_CATALOG = ROOT / "data/fixtures/exercises.json"
DRAFT_CATALOG = ROOT / "data/fixtures/exercises_expansion_draft.json"
IMAGE_DIR = ROOT / "data/fixtures/exercise-images"
PORTRAIT_REF = ROOT / "apps/web/public/images/nyxara-fit-gym-portrait.webp"
WORKOUT_REF = ROOT / "apps/web/public/images/nyxara-fit-gym-workout.webp"

HEAVY_GYM_EQUIPMENT = {
    "barbell",
    "rack",
    "cable",
    "smith_machine",
    "leg_press_machine",
    "leg_extension_machine",
    "leg_curl_machine",
    "chest_press_machine",
    "pec_deck_machine",
    "row_machine",
    "lat_pulldown_machine",
    "shoulder_press_machine",
    "back_extension_bench",
    "calf_raise_machine",
    "dip_station",
    "pullup_bar",
}

EQUIPMENT_EN = {
    "backpack": "compact everyday backpack",
    "band": "matte charcoal resistance band",
    "barbell": "standard Olympic barbell with matte black plates",
    "bench": "minimalist black padded weight bench",
    "cable": "modern cable pulley machine",
    "chair": "sturdy minimalist light-oak wooden chair",
    "counter": "clean waist-high minimalist wooden counter/bar",
    "dumbbell": "matte black hex dumbbells",
    "mat": "clean matte warm-grey exercise mat",
    "rack": "modern squat rack with subtle red accents",
    "wall": "clean warm cream studio wall",
    "back_extension_bench": "modern 45-degree back extension bench",
    "leg_press_machine": "modern 45-degree leg press machine",
    "chest_press_machine": "modern seated chest press machine",
    "pullup_bar": "clean black overhead pull-up bar",
    "row_machine": "modern seated chest-supported row machine",
    "shoulder_press_machine": "modern seated shoulder press machine",
    "leg_extension_machine": "modern seated leg extension machine",
    "leg_curl_machine": "modern leg curl machine",
    "lat_pulldown_machine": "modern lat pulldown machine",
    "pec_deck_machine": "modern pec deck chest fly machine",
    "dip_station": "clean black parallel dip bars",
    "calf_raise_machine": "modern standing calf raise machine",
    "smith_machine": "modern Smith machine barbell rack",
    "kettlebell": "matte black cast-iron kettlebell",
    "jump_rope": "minimalist black speed jump rope",
}


def load_entries(source: str) -> list[dict]:
    existing = json.loads(EXISTING_CATALOG.read_text(encoding="utf-8"))
    draft = json.loads(DRAFT_CATALOG.read_text(encoding="utf-8")) if DRAFT_CATALOG.is_file() else []
    if source == "existing":
        return existing
    if source == "draft":
        return draft
    return existing + draft


def scene_description(entry: dict) -> str:
    equipment = set(entry["exercise"]["equipment"])
    if equipment & HEAVY_GYM_EQUIPMENT:
        return (
            "Bright sunlit minimalist architectural gym studio with soft light-grey stone wall, "
            "clean dark matte rubber floor, crisp natural daylight from tall windows, zero clutter "
            "and no other people or extra racks behind the subject."
        )
    return (
        "Bright sunlit minimalist studio with a soft warm cream seamless matte wall, crisp white "
        "baseboard, and light natural oak wood floor, soft natural window sunlight shadows, zero clutter."
    )


def build_frame1_prompt(entry: dict) -> str:
    ex = entry["exercise"]
    guide = entry["guide"]
    eq_list = [EQUIPMENT_EN.get(item, item.replace("_", " ")) for item in ex["equipment"]]
    eq_text = ", ".join(eq_list) if eq_list else "no equipment (bodyweight only)"
    step_start = guide["steps"][0]

    return (
        f"Generate Frame 1 (STARTING POSITION) of a 2-frame exercise demonstration photo for "
        f"'{ex['id'].replace('-', ' ')}' ({ex['name_vi']}), using the EXACT young Vietnamese woman, "
        f"face, sleek high ponytail with soft wispy strands, athletic physique, deep crimson-red "
        f"racerback athletic tank top, matte charcoal-grey high-waisted ankle leggings, and black "
        f"athletic sneakers with white soles shown in the reference images.\n\n"
        f"Equipment: {eq_text}.\n"
        f"Pose (STARTING POSITION): Three-quarter side view that clearly shows full body alignment, "
        f"joints, and equipment setup. Demonstrate the exact start setup: {step_start}\n"
        f"Setting: {scene_description(entry)}\n"
        f"Composition: Square 1:1 full-body shot centered with comfortable breathing room on all sides "
        f"so the exercise reads clearly even as a 64x64 thumbnail. Photorealistic commercial fitness "
        f"photography. No text, no arrows, no watermarks, no UI overlays."
    )


def build_frame2_prompt(entry: dict) -> str:
    ex = entry["exercise"]
    guide = entry["guide"]
    step_peak = guide["steps"][1] if len(guide["steps"]) > 1 else guide["steps"][0]
    timed = bool(entry.get("timed"))
    motion_note = (
        "Show the engaged hold / full active extension phase with unmistakable posture contrast from Frame 1"
        if timed
        else "Show the peak contraction / bottom-or-top working position of the repetition with clear, textbook movement amplitude from Frame 1"
    )

    return (
        f"Edit/generate Frame 2 (PEAK / WORKING POSITION) of the 2-frame exercise animation for "
        f"'{ex['id'].replace('-', ' ')}' ({ex['name_vi']}), based STRICTLY on Frame 1 (first reference image) "
        f"and preserving the exact woman's face from the portrait reference (second reference image).\n\n"
        f"CRITICAL CONSISTENCY LOCK:\n"
        f"- Keep the EXACT same camera position, focal length, 1:1 framing, studio wall, baseboard/floor "
        f"position, lighting, and sunlight shadows as Frame 1.\n"
        f"- Keep planted feet, chair, mat, bench, or fixed machine base in the EXACT same pixel spots as Frame 1.\n"
        f"- Keep the EXACT same woman, hairstyle, crimson-red racerback tank, charcoal leggings, and black sneakers.\n"
        f"- ONLY move her body and mobile weights/bands into the peak working position: {step_peak}\n"
        f"- {motion_note}.\n"
        f"- Avoid common form error: {guide['common_mistake']}\n"
        f"Photorealistic commercial fitness photography. No text, no arrows, no watermarks."
    )


def convert_to_png(src: Path, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-vf", "scale=1024:-1", str(dst)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return dst


def generate_openai(prompt: str, ref_paths: list[Path], out_path: Path, model: str, api_key: str) -> None:
    boundary = f"----NyxaraBoundary{uuid.uuid4().hex}"
    body = bytearray()

    def add_field(name: str, value: str) -> None:
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        body.extend(value.encode("utf-8"))
        body.extend(b"\r\n")

    def add_file(name: str, path: Path, mime: str) -> None:
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(
            f'Content-Disposition: form-data; name="{name}"; filename="{path.name}"\r\n'.encode()
        )
        body.extend(f"Content-Type: {mime}\r\n\r\n".encode())
        body.extend(path.read_bytes())
        body.extend(b"\r\n")

    add_field("model", model)
    add_field("prompt", prompt)
    add_field("size", "1024x1024")
    add_field("quality", "medium")
    for ref in ref_paths:
        mime = "image/png" if ref.suffix.lower() == ".png" else "image/webp"
        add_file("image[]", ref, mime)
    body.extend(f"--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        "https://api.openai.com/v1/images/edits",
        data=bytes(body),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"OpenAI HTTP {exc.code}: {detail}") from exc

    b64_data = payload["data"][0].get("b64_json")
    if not b64_data:
        raise RuntimeError(f"Unexpected OpenAI response without b64_json: {payload.keys()}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(base64.b64decode(b64_data))


def generate_gemini(prompt: str, ref_paths: list[Path], out_path: Path, model: str, api_key: str) -> None:
    parts: list[dict] = [{"text": prompt}]
    for ref in ref_paths:
        mime = "image/png" if ref.suffix.lower() == ".png" else "image/webp"
        parts.append(
            {
                "inline_data": {
                    "mime_type": mime,
                    "data": base64.b64encode(ref.read_bytes()).decode("ascii"),
                }
            }
        )

    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"responseModalities": ["IMAGE"]},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini HTTP {exc.code}: {detail}") from exc

    for candidate in data.get("candidates", []):
        for part in candidate.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                out_path.parent.mkdir(parents=True, exist_ok=True)
                out_path.write_bytes(base64.b64decode(inline["data"]))
                return
    raise RuntimeError(f"No image returned by Gemini: {json.dumps(data)[:400]}")


def assemble_animated_webp(
    frame1: Path,
    frame2: Path,
    out_webp: Path,
    *,
    size: int = 768,
    quality: int = 82,
    durations_ms: tuple[int, int] = (1000, 1150),
) -> None:
    out_webp.parent.mkdir(parents=True, exist_ok=True)
    concat_file = frame1.parent / "frames.txt"
    d1, d2 = durations_ms[0] / 1000.0, durations_ms[1] / 1000.0
    concat_file.write_text(
        f"file '{frame1.resolve()}'\n"
        f"duration {d1:.2f}\n"
        f"file '{frame2.resolve()}'\n"
        f"duration {d2:.2f}\n"
        f"file '{frame2.resolve()}'\n",
        encoding="utf-8",
    )
    total = d1 + d2
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_file),
            "-t",
            f"{total:.2f}",
            "-vf",
            f"scale={size}:{size}:force_original_aspect_ratio=increase,crop={size}:{size}",
            "-vcodec",
            "libwebp_anim",
            "-lossless",
            "0",
            "-compression_level",
            "6",
            "-q:v",
            str(quality),
            "-loop",
            "0",
            "-fps_mode",
            "vfr",
            str(out_webp),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # Patch exact RIFF ANMF 24-bit frame durations in ms for consistent loop rhythm
    raw = bytearray(out_webp.read_bytes())
    pos, idx = 12, 0
    while pos < len(raw) and idx < len(durations_ms):
        tag = bytes(raw[pos : pos + 4])
        chunk_size = struct.unpack("<I", raw[pos + 4 : pos + 8])[0]
        if tag == b"ANMF":
            raw[pos + 20 : pos + 23] = durations_ms[idx].to_bytes(3, "little")
            idx += 1
        pos += 8 + chunk_size + (chunk_size % 2)
    out_webp.write_bytes(raw)


def merge_ready_draft_exercises() -> None:
    existing = json.loads(EXISTING_CATALOG.read_text(encoding="utf-8"))
    draft = json.loads(DRAFT_CATALOG.read_text(encoding="utf-8"))
    existing_ids = {item["exercise"]["id"] for item in existing}

    merged = []
    pending = []
    for item in draft:
        ex_id = item["exercise"]["id"]
        if ex_id in existing_ids:
            continue
        if (IMAGE_DIR / f"{ex_id}.webp").is_file():
            merged.append(item)
        else:
            pending.append(ex_id)

    if not merged:
        print(f"No draft exercises have generated .webp files yet ({len(pending)} still pending).")
        return

    updated = existing + merged
    EXISTING_CATALOG.write_text(
        json.dumps(updated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"Merged {len(merged)} ready exercises into {EXISTING_CATALOG} "
        f"(total: {len(updated)}, still pending images: {len(pending)})."
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Nyxara Fit Animated WebP exercise illustrations.")
    parser.add_argument("--provider", choices=("openai", "gemini"), default="openai")
    parser.add_argument("--model", default=None, help="Override image model name")
    parser.add_argument("--source", choices=("existing", "draft", "all"), default="draft")
    parser.add_argument("--ids", default="", help="Comma-separated subset of exercise IDs")
    parser.add_argument("--limit", type=int, default=0, help="Max exercises to process (0 = all)")
    parser.add_argument("--work-dir", type=Path, default=Path("/tmp/nyxara-exercise-frames"))
    parser.add_argument("--overwrite", action="store_true", help="Regenerate even if target .webp exists")
    parser.add_argument("--dry-run", action="store_true", help="Print prompts without calling APIs")
    parser.add_argument("--merge-draft", action="store_true", help="Merge draft items with ready .webp into exercises.json")
    parser.add_argument("--delay", type=float, default=1.0, help="Seconds to pause between exercises")
    args = parser.parse_args()

    if args.merge_draft:
        merge_ready_draft_exercises()
        return 0

    if not shutil.which("ffmpeg"):
        print("Error: ffmpeg is required on PATH.", file=sys.stderr)
        return 1

    entries = load_entries(args.source)
    if args.ids:
        wanted = {item.strip() for item in args.ids.split(",") if item.strip()}
        entries = [entry for entry in entries if entry["exercise"]["id"] in wanted]

    if not args.overwrite:
        entries = [
            entry
            for entry in entries
            if not (IMAGE_DIR / f"{entry['exercise']['id']}.webp").is_file()
        ]

    if args.limit > 0:
        entries = entries[: args.limit]

    if not entries:
        print("Nothing to generate (all matching exercises already have .webp files; pass --overwrite to replace).")
        return 0

    if args.dry_run:
        for entry in entries:
            ex_id = entry["exercise"]["id"]
            print(f"=== {ex_id} ({entry['exercise']['name_vi']}) ===")
            print("[Frame 1]", build_frame1_prompt(entry))
            print("[Frame 2]", build_frame2_prompt(entry))
            print()
        print(f"Dry run complete: {len(entries)} exercise(s) queued.")
        return 0

    env_var = "OPENAI_API_KEY" if args.provider == "openai" else "GEMINI_API_KEY"
    api_key = os.environ.get(env_var, "").strip()
    if not api_key:
        print(f"Error: set {env_var} in your environment first.", file=sys.stderr)
        return 1

    model = args.model or ("gpt-image-1" if args.provider == "openai" else "gemini-2.5-flash-image")

    # OpenAI edits works most reliably with PNG references
    ref_dir = args.work_dir / "_refs"
    portrait_ref = convert_to_png(PORTRAIT_REF, ref_dir / "portrait.png")
    workout_ref = convert_to_png(WORKOUT_REF, ref_dir / "workout.png")

    gen_fn = generate_openai if args.provider == "openai" else generate_gemini

    for idx, entry in enumerate(entries, start=1):
        ex_id = entry["exercise"]["id"]
        ex_dir = args.work_dir / ex_id
        frame1_path = ex_dir / "frame1_start.png"
        frame2_path = ex_dir / "frame2_peak.png"
        out_webp = IMAGE_DIR / f"{ex_id}.webp"

        print(f"[{idx}/{len(entries)}] Generating {ex_id} ({entry['exercise']['name_vi']})...")
        if not frame1_path.is_file() or args.overwrite:
            gen_fn(build_frame1_prompt(entry), [portrait_ref, workout_ref], frame1_path, model, api_key)
        if not frame2_path.is_file() or args.overwrite:
            gen_fn(build_frame2_prompt(entry), [frame1_path, portrait_ref], frame2_path, model, api_key)

        durations = (1200, 1200) if entry.get("timed") else (1000, 1150)
        assemble_animated_webp(frame1_path, frame2_path, out_webp, durations_ms=durations)
        size_kb = out_webp.stat().st_size / 1024
        print(f"  -> Saved {out_webp.relative_to(ROOT)} ({size_kb:.1f} KB)")
        if idx < len(entries) and args.delay > 0:
            time.sleep(args.delay)

    print("Done! Run with --merge-draft to merge ready draft exercises into exercises.json.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
