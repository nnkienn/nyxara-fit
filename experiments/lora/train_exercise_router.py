"""Huấn luyện LoRA để chọn công cụ, dùng duy nhất dữ liệu tổng hợp đã kiểm tra."""

import argparse
import hashlib
import json
import random
import sys
from pathlib import Path

import torch
from peft import LoraConfig, TaskType, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "apps/backend"))

from app.application.prompts.exercise_agent import EXERCISE_AGENT_V1  # noqa: E402

DATASET = Path(__file__).with_name("exercise_intents_v1.json")
TOOLS = {"today_plan", "lookup_guide", "compare_guides", "abstain"}


# nnkienn: tách train và held-out, chặn câu lặp giữa hai tập
def load_examples(raw: bytes) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    dataset = json.loads(raw)
    splits = []
    seen = set()
    for split in ("train", "held_out"):
        assert set(dataset[split]) == TOOLS
        examples = []
        for label, questions in dataset[split].items():
            assert questions
            for question in questions:
                key = question.casefold().strip()
                assert key and key not in seen
                seen.add(key)
                examples.append((question, label))
        splits.append(examples)
    return splits[0], splits[1]


# nnkienn: cùng prompt định tuyến với API và chỉ tính loss trên phản hồi
def make_prompt(tokenizer, question: str) -> str:
    return tokenizer.apply_chat_template(
        [
            {"role": "system", "content": EXERCISE_AGENT_V1},
            {"role": "user", "content": json.dumps({"question": question}, ensure_ascii=False)},
        ],
        tokenize=False,
        add_generation_prompt=True,
    )


# nnkienn: đo đúng tên công cụ, JSON sai được tính là dự đoán sai
def evaluate(model, tokenizer, examples: list[tuple[str, str]], device: str) -> dict:
    model.eval()
    correct = abstained = 0
    with torch.inference_mode():
        for question, expected in examples:
            inputs = tokenizer(make_prompt(tokenizer, question), return_tensors="pt").to(device)
            ids = model.generate(
                **inputs, do_sample=False, max_new_tokens=28, pad_token_id=tokenizer.eos_token_id
            )
            response = tokenizer.decode(
                ids[0, inputs.input_ids.shape[1]:], skip_special_tokens=True
            )
            try:
                guess = json.loads(response)
            except ValueError:
                guess = None
            match = guess == {"tool": expected}
            correct += match
            abstained += match and expected == "abstain"
    return {
        "correct": correct,
        "count": len(examples),
        "accuracy": correct / len(examples),
        "abstain_recall": abstained / sum(label == "abstain" for _, label in examples),
    }


# nnkienn: huấn luyện LoRA thật và lưu số đo để so với checkpoint gốc
def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-path", type=Path, required=True)
    parser.add_argument("--base-revision", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=3)
    args = parser.parse_args()
    if args.epochs < 1 or args.output.exists():
        raise SystemExit("Cần ít nhất một epoch và đường dẫn output mới.")
    torch.manual_seed(42)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device == "cuda" and torch.cuda.is_bf16_supported() else torch.float32
    raw = DATASET.read_bytes()
    train, held_out = load_examples(raw)
    tokenizer = AutoTokenizer.from_pretrained(args.model_path, local_files_only=True)
    base = AutoModelForCausalLM.from_pretrained(
        args.model_path, local_files_only=True, torch_dtype=dtype, use_safetensors=True,
    ).to(device)
    before = evaluate(base, tokenizer, held_out, device)
    print("BASE", before, flush=True)
    model = get_peft_model(base, LoraConfig(
        task_type=TaskType.CAUSAL_LM, r=8, lora_alpha=16, lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "up_proj", "down_proj"],
    ))
    model.print_trainable_parameters()
    optimizer = torch.optim.AdamW(
        (param for param in model.parameters() if param.requires_grad), lr=3e-4
    )
    rng = random.Random(42)
    for epoch in range(args.epochs):
        model.train()
        rng.shuffle(train)
        losses = []
        for question, expected in train:
            prompt = make_prompt(tokenizer, question)
            prefix = tokenizer(prompt, add_special_tokens=False)["input_ids"]
            suffix = tokenizer(
                json.dumps({"tool": expected}) + tokenizer.eos_token, add_special_tokens=False,
            )["input_ids"]
            inputs = torch.tensor([prefix + suffix], device=device)
            labels = torch.tensor([[-100] * len(prefix) + suffix], device=device)
            optimizer.zero_grad(set_to_none=True)
            loss = model(input_ids=inputs, labels=labels, use_cache=False).loss
            loss.backward()
            optimizer.step()
            losses.append(loss.detach().item())
        print(f"epoch {epoch + 1}: loss {sum(losses) / len(losses):.4f}", flush=True)

    after = evaluate(model, tokenizer, held_out, device)
    print("LORA", after, flush=True)
    args.output.mkdir(parents=True)
    model.save_pretrained(args.output, safe_serialization=True)
    artifact = args.output / "adapter_model.safetensors"
    report = {
        "dataset_sha256": hashlib.sha256(raw).hexdigest(),
        "base_revision": args.base_revision,
        "prompt_sha256": hashlib.sha256(EXERCISE_AGENT_V1.encode()).hexdigest(),
        "device": device,
        "epochs": args.epochs,
        "baseline": before,
        "candidate": after,
        "adapter_sha256": hashlib.sha256(artifact.read_bytes()).hexdigest(),
    }
    (args.output / "eval.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
