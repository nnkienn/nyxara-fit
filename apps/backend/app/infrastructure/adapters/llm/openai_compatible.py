from base64 import b64encode
from math import isfinite

import httpx

from app.domain.ports.llm import LLMUnavailable


# nnkienn: dùng JSON mode của Ollama qua API chat tương thích OpenAI
class OpenAICompatibleLLM:
    def __init__(self, client: httpx.AsyncClient, model: str) -> None:
        self.client = client
        self.model = model

    # nnkienn: giới hạn độ dài và ánh xạ lỗi của dịch vụ model
    async def complete_json(self, system: str, prompt: str, *, image: bytes | None = None) -> str:
        content = prompt if image is None else [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {
                "url": "data:image/jpeg;base64," + b64encode(image).decode("ascii"),
            }},
        ]
        options = {} if image is None else {"timeout": httpx.Timeout(45, connect=2)}
        try:
            response = await self.client.post(
                "chat/completions",
                json={
                    "model": self.model,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": content},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0,
                    "max_tokens": 1400 if image is None else 256,
                },
                **options,
            )
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as error:
            raise LLMUnavailable from error
        if not isinstance(content, str) or not content.strip():
            raise LLMUnavailable
        return content


# nnkienn: lấy embedding theo lô và kiểm tra thứ tự do Ollama trả về
class OpenAICompatibleEmbedder:
    def __init__(self, client: httpx.AsyncClient, model: str) -> None:
        self.client = client
        self.model = model

    # nnkienn: xác thực số lượng và giá trị vector trước khi đưa vào index
    async def embed(self, texts: list[str]) -> list[list[float]]:
        try:
            response = await self.client.post(
                "embeddings", json={"model": self.model, "input": texts}
            )
            response.raise_for_status()
            rows = sorted(response.json()["data"], key=lambda row: row["index"])
            if [row["index"] for row in rows] != list(range(len(texts))):
                raise LLMUnavailable
            vectors = [[float(value) for value in row["embedding"]] for row in rows]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, OverflowError) as error:
            raise LLMUnavailable from error
        if any(not vector or not all(map(isfinite, vector)) for vector in vectors):
            raise LLMUnavailable
        return vectors


# nnkienn: kết nối dịch vụ cross-encoder qua mạng nội bộ Compose
class LocalReranker:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self.client = client

    # nnkienn: giữ điểm đúng thứ tự của lô đầu vào
    async def score(self, question: str, documents: list[str]) -> list[float]:
        try:
            response = await self.client.post(
                "/rerank", json={"query": question, "documents": documents}
            )
            response.raise_for_status()
            scores = [float(score) for score in response.json()["scores"]]
        except (httpx.HTTPError, KeyError, TypeError, ValueError, OverflowError) as error:
            raise LLMUnavailable from error
        if len(scores) != len(documents) or not all(map(isfinite, scores)):
            raise LLMUnavailable
        return scores
