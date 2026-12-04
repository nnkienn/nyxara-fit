import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.application.exercise_graph import related_passages
from app.application.exercise_retrieval import ExerciseRetriever, Passage, bm25, guide_passages
from app.application.prompts.exercise_question import EXERCISE_EVIDENCE_V1
from app.domain.catalog import CatalogExercise
from app.domain.ports.llm import LLMClient, LLMUnavailable
from app.domain.text import terms


# nnkienn: trả trạng thái và đoạn dẫn nguồn lấy trực tiếp từ kho hướng dẫn
@dataclass(frozen=True)
class ExerciseAnswer:
    status: Literal["answered", "insufficient", "urgent", "unavailable"]
    message: str
    sources: tuple[Passage, ...] = ()


# nnkienn: giới hạn output của bước chấm và xếp hạng nguồn
class Evidence(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    evidence_ids: list[str] = Field(max_length=2)
    search_query: str = Field(default="", max_length=240)


# nnkienn: chạy truy xuất lai, chấm lại và tìm bổ sung khi thiếu nguồn
class ExerciseQuestions:
    # nnkienn: dùng chung bộ truy xuất và model chấm nguồn trong vòng đời API
    def __init__(
        self, llm: LLMClient | None, retriever: ExerciseRetriever, router: LLMClient | None = None
    ) -> None:
        self.llm = llm
        self.router = router if router is not None else llm
        self.retriever = retriever

    # nnkienn: cho phép model chọn nguồn, backend lấy đoạn nguyên bản để trả lời
    async def answer(
        self, question: str, catalog: list[CatalogExercise], exercise_id: str | None,
        *, compare: bool = False,
        backup: Callable[[], Awaitable[LLMClient | None]] | None = None,
    ) -> ExerciseAnswer:
        if self.llm is None:
            return await self.answer_with_backup(question, catalog, exercise_id, compare, backup)
        try:
            async with asyncio.timeout(28):
                passages = guide_passages(catalog)
                candidates = await self.retriever.search(question, passages, exercise_id)
                cutoff = 1 if exercise_id else 5
                group = candidates[:cutoff]
                if compare and not exercise_id:
                    neighbors = related_passages(catalog, passages, candidates[:2])
                    group = list({p.id: p for p in (*group[:3], *neighbors[:4])}.values())
                for attempt in range(2):
                    if not group:
                        break
                    prompt = json.dumps({
                        "question": question,
                        "passages": [
                            {"id": p.id, "exercise": p.title,
                             "section": "Các bước tập" if p.section == "steps" else "Lỗi hay gặp",
                             "text": p.text}
                            for p in group
                        ],
                    }, ensure_ascii=False)
                    raw = await self.llm.complete_json(EXERCISE_EVIDENCE_V1, prompt)
                    try:
                        evidence = Evidence.model_validate_json(raw)
                    except ValueError:
                        evidence = Evidence(evidence_ids=[])
                    else:
                        by_id = {p.id: p for p in group}
                        ids = evidence.evidence_ids
                        if ids and len(set(ids)) == len(ids) and all(key in by_id for key in ids):
                            return ExerciseAnswer(
                                "answered", "Theo hướng dẫn trong kho bài tập:",
                                tuple(by_id[key] for key in ids),
                            )
                    if attempt == 0:
                        remaining = candidates[cutoff:14]
                        rewrite = evidence.search_query.strip()
                        if (
                            rewrite
                            and not exercise_id
                            and rewrite.casefold() != question.casefold()
                        ):
                            expanded = await self.retriever.search(
                                rewrite, passages, exercise_id
                            )
                            seen = {p.id for p in group}
                            remaining = list({
                                p.id: p for p in (*expanded, *remaining) if p.id not in seen
                            }.values())[:9]
                        group = remaining
        except (LLMUnavailable, TimeoutError):
            return await self.answer_with_backup(question, catalog, exercise_id, compare, backup)
        return ExerciseAnswer(
            "insufficient", "Kho hướng dẫn chưa có câu trả lời đủ rõ cho câu hỏi này."
        )

    # nnkienn: API dự phòng chỉ nhận mục đích cố định và đoạn hướng dẫn đã công khai
    async def answer_with_backup(
        self, question: str, catalog: list[CatalogExercise], exercise_id: str | None, compare: bool,
        backup: Callable[[], Awaitable[LLMClient | None]] | None,
    ) -> ExerciseAnswer:
        unavailable = ExerciseAnswer("unavailable", "Hỏi đáp bài tập tạm thời chưa khả dụng.")
        passages = guide_passages(catalog)
        by_id = {p.id: p for p in passages if exercise_id is None or exercise_id == p.exercise_id}
        ranked = bm25(question, list(by_id.values()))[:4]
        if not ranked or backup is None or (model := await backup()) is None:
            return unavailable
        tokens = set(terms(question))
        question_type = ("So sánh kỹ thuật các nguồn phù hợp." if compare else
                         "Tìm lỗi hay gặp trong bài." if {"loi", "mistake"} & tokens else
                         "Tìm hướng dẫn kỹ thuật theo các nguồn đã xếp hạng.")
        payload = json.dumps({"question": question_type, "passages": [
            {"id": key, "exercise": by_id[key].title, "section": by_id[key].section,
             "text": by_id[key].text} for key in ranked
        ]}, ensure_ascii=False)
        try:
            async with asyncio.timeout(6):
                raw = await model.complete_json(EXERCISE_EVIDENCE_V1, payload)
                keys = Evidence.model_validate_json(raw).evidence_ids
            if keys and len(set(keys)) == len(keys) and all(key in ranked for key in keys):
                return ExerciseAnswer("answered", "Theo hướng dẫn trong kho bài tập:",
                                      tuple(by_id[key] for key in keys))
        except (LLMUnavailable, TimeoutError, ValueError):
            pass
        return unavailable
