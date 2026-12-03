import httpx

from app.domain.ports.llm import LLMUnavailable


# nnkienn: dùng JSON mode của Ollama qua API chat tương thích OpenAI
class OpenAICompatibleLLM:
    def __init__(self, client: httpx.AsyncClient, model: str) -> None:
        self.client = client
        self.model = model

    # nnkienn: giới hạn độ dài và ánh xạ lỗi của dịch vụ model
    async def complete_json(self, system: str, prompt: str) -> str:
        try:
            response = await self.client.post(
                "chat/completions",
                json={
                    "model": self.model,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": prompt},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0,
                    "max_tokens": 1400,
                },
            )
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as error:
            raise LLMUnavailable from error
        if not isinstance(content, str) or not content.strip():
            raise LLMUnavailable
        return content
