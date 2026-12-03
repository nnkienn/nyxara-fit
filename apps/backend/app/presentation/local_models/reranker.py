import os

import torch
from fastapi import FastAPI
from pydantic import BaseModel, Field
from transformers import AutoModelForSequenceClassification, AutoTokenizer

# nnkienn: cùng cross-encoder với Nyxara Core, chạy từ snapshot đã tải trên máy
model_path = os.environ["BGE_RERANKER_MODEL_PATH"]
tokenizer = AutoTokenizer.from_pretrained(model_path, local_files_only=True)
model = AutoModelForSequenceClassification.from_pretrained(
    model_path, local_files_only=True, use_safetensors=True
).eval()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


# nnkienn: giới hạn kích thước lô cross-encoder để không nghẽn máy local
class RerankInput(BaseModel):
    query: str = Field(min_length=1, max_length=400)
    documents: list[str] = Field(min_length=1, max_length=14)


# nnkienn: xác nhận model đã nạp và sẵn sàng
@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# nnkienn: chấm cặp câu hỏi và đoạn tài liệu bằng cross-encoder
@app.post("/rerank")
def rerank(payload: RerankInput) -> dict[str, list[float]]:
    pairs = [[payload.query, text] for text in payload.documents]
    batch = tokenizer(pairs, padding=True, truncation=True, max_length=512, return_tensors="pt")
    with torch.inference_mode():
        scores = model(**batch).logits.reshape(-1).tolist()
    return {"scores": scores}
