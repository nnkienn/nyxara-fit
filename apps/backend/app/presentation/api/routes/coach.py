import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import replace
from datetime import UTC, datetime
from functools import partial
from hashlib import sha256
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4, uuid5

from fastapi import APIRouter, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    TypeAdapter,
    model_validator,
)
from redis.exceptions import LockError

from app.application.auth.authorization import authorize
from app.application.billing import billing_plan, reserve_ai
from app.application.coach import (
    CoachAnswer,
    CoachMemory,
    CoachTools,
    CoachTurn,
    coach_answer,
    measured_answer,
    urgent,
)
from app.domain.errors import HealthConflict
from app.domain.health.safety import urgent_advice
from app.infrastructure.adapters.llm.metrics import consent_held, save_feedback
from app.presentation.api.auth_dependencies import Auth, CurrentActor, request_locale
from app.presentation.api.dependencies import (
    BackupAI,
    ExerciseGuidance,
    Meals,
    TodayWorkouts,
    Tracking,
    UserMemory,
)

router = APIRouter(prefix="/coach", tags=["AI coach"])
MEMORY_TTL = 1800
memory_codec = TypeAdapter(CoachMemory)
answer_codec = TypeAdapter(CoachAnswer)


# nnkienn: mã lần gửi và quyết định được ràng buộc vào phiên xác thực
class CoachMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
    exercise_id: (
        Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=80)]
        | None
    ) = None
    history: Annotated[list[CoachTurn], Field(max_length=8)] = []
    operation_id: UUID | None = None
    decision_id: UUID | None = None
    accept: bool = True


# nnkienn: mã hoá sự kiện tiến trình NDJSON tương thích client cũ và mang tên bước thật
def progress_event(step: str | None = None) -> bytes:
    payload = {"type": "progress", "step": step} if step else {"type": "progress"}
    return (json.dumps(payload, ensure_ascii=False) + "\n").encode()


# nnkienn: gửi ngay lời đã kiểm kèm câu trả lời có cấu trúc, không chia cụm hay sleep giả
async def answer_stream(answer: CoachAnswer, step: str | None = None) -> AsyncIterator[bytes]:
    yield progress_event(step)
    yield (json.dumps({"type": "text", "text": answer.message}, ensure_ascii=False) + "\n").encode()
    yield b'{"type":"answer","answer":' + answer_codec.dump_json(answer) + b"}\n"


# nnkienn: kiểm khẩn cấp trước cache và quota, phát tiến trình thật khi từng công cụ chạy
@router.post(
    "/messages",
    operation_id="sendCoachMessage",
    response_model=CoachAnswer,
    responses={200: {"content": {"application/x-ndjson": {"schema": {"type": "string"}}}}},
)
async def send_message(
    payload: CoachMessageInput,
    auth: Auth,
    actor: CurrentActor,
    guidance: ExerciseGuidance,
    workouts: TodayWorkouts,
    meals: Meals,
    tracking: Tracking,
    preferences: UserMemory,
    backup: BackupAI,
    request: Request,
    response: Response,
) -> CoachAnswer | StreamingResponse:
    authorize(actor, "chat", actor.profile_id)
    response.headers["Cache-Control"] = "no-store"
    locale = request_locale(request)
    state = request.app.state
    started = datetime.now(UTC)
    wants_ndjson = "application/x-ndjson" in request.headers.get("accept", "")
    if urgent(payload.message):
        answer = CoachAnswer("urgent", urgent_advice(locale))
        async with state.session_factory.begin() as db:
            if await consent_held(db, actor.profile_id, started):
                answer = measured_answer(answer)
        if wants_ndjson:
            return StreamingResponse(
                answer_stream(answer),
                media_type="application/x-ndjson",
                headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
            )
        return answer
    operation = payload.operation_id or uuid4()
    key = f"fit:coach-session:{actor.profile_id}:{actor.session_id}"
    response_key = f"{key}:reply:{operation}"
    fingerprint = sha256(
        f"{locale}:{payload.model_dump_json(exclude={'history'})}".encode()
    ).hexdigest()
    redis = state.coach_redis

    # nnkienn: chỉ trả hạn mức, lời mời và thông tin tài khoản không vào chat
    async def remaining_quota() -> int:
        plan = await billing_plan(auth.store, auth.limiter, actor, auth.public_web_url)
        return plan.quota.coach.remaining

    lock = redis.lock(f"{key}:lock", timeout=60, blocking_timeout=5)
    try:
        acquired = await lock.acquire()
    except LockError as error:
        raise HealthConflict(
            "I'm still working on your previous message. Please try again in a moment."
            if locale == "en"
            else "Mình đang xử lý tin trước. Bạn thử lại sau giây lát nhé."
        ) from error
    if not acquired:
        raise HealthConflict(
            "I'm still working on your previous message. Please try again in a moment."
            if locale == "en"
            else "Mình đang xử lý tin trước. Bạn thử lại sau giây lát nhé."
        )

    # nnkienn: trả khoá an toàn kể cả khi phiên stream kết thúc sớm hoặc quá hạn
    async def release_lock() -> None:
        try:
            await lock.release()
        except LockError:
            pass

    try:
        cached = await redis.get(response_key)
        if cached:
            await release_lock()
            original, body = cached.split(b"\n", 1)
            if original.decode() != fingerprint:
                raise HealthConflict(
                    "This message ID was already used. Please send a new message."
                    if locale == "en"
                    else "Mã tin nhắn đã dùng. Bạn gửi lại bằng một lượt mới nhé."
                )
            answer = answer_codec.validate_json(body)
            if wants_ndjson:
                return StreamingResponse(
                    answer_stream(answer),
                    media_type="application/x-ndjson",
                    headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
                )
            return answer
        saved = await redis.get(key)
        memory = memory_codec.validate_json(saved) if saved else CoachMemory()

        # nnkienn: chạy coach và lưu lại trạng thái phiên sau khi đối chiếu quyền đồng ý
        async def compute_and_save(
            on_progress=None,
        ) -> CoachAnswer:
            tools = CoachTools(
                actor,
                payload.message,
                payload.exercise_id,
                guidance,
                workouts,
                meals,
                tracking,
                state.exercise_retriever,
                memory=memory,
                operation_id=uuid5(actor.session_id, str(operation)),
                remaining_quota=remaining_quota,
                decision_id=payload.decision_id,
                accept=payload.accept,
                preferences=preferences,
                locale=locale,
                on_progress=on_progress,
            )
            result = await coach_answer(
                tools,
                payload.history,
                state.llm,
                backup,
                partial(reserve_ai, auth.store, auth.limiter, actor, "coach"),
            )
            async with state.session_factory.begin() as db:
                if not await consent_held(db, actor.profile_id, started):
                    result = replace(result, call_id=None)
                else:
                    async with redis.pipeline() as updates:
                        updates.set(key, memory_codec.dump_json(memory), ex=MEMORY_TTL)
                        updates.set(
                            response_key,
                            fingerprint.encode() + b"\n" + answer_codec.dump_json(result),
                            ex=MEMORY_TTL,
                        )
                        await updates.execute()
            return result

        if not wants_ndjson:
            try:
                return await compute_and_save()
            finally:
                await release_lock()

        queue: asyncio.Queue[
            tuple[Literal["progress", "answer", "error"], object]
        ] = asyncio.Queue()

        # nnkienn: đẩy sự kiện tiến trình thật vào hàng đợi stream khi từng công cụ bắt đầu
        async def push_progress(step: str) -> None:
            await queue.put(("progress", step))

        # nnkienn: chạy coach trong task riêng để tiến trình thật phát ra trước khi có câu cuối
        async def produce() -> None:
            try:
                result = await compute_and_save(on_progress=push_progress)
                await queue.put(("answer", result))
            except BaseException as error:
                await queue.put(("error", error))

        task = asyncio.create_task(produce())
        first_kind, first_payload = await queue.get()
        if first_kind == "error":
            await release_lock()
            assert isinstance(first_payload, BaseException)
            raise first_payload

        # nnkienn: phát các bước progress thật rồi mới gửi lời đã kiểm và answer hoàn chỉnh
        async def live_stream() -> AsyncIterator[bytes]:
            emitted_progress = False
            try:
                kind, item = first_kind, first_payload
                while True:
                    if kind == "progress":
                        emitted_progress = True
                        yield progress_event(str(item))
                    elif kind == "answer":
                        if not emitted_progress:
                            yield progress_event()
                        assert isinstance(item, CoachAnswer)
                        yield (
                            json.dumps(
                                {"type": "text", "text": item.message}, ensure_ascii=False
                            )
                            + "\n"
                        ).encode()
                        yield (
                            b'{"type":"answer","answer":'
                            + answer_codec.dump_json(item)
                            + b"}\n"
                        )
                        break
                    else:
                        assert isinstance(item, BaseException)
                        raise item
                    kind, item = await queue.get()
            finally:
                if not task.done():
                    task.cancel()
                    try:
                        await task
                    except asyncio.CancelledError:
                        pass
                await release_lock()

        return StreamingResponse(
            live_stream(),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
    except BaseException:
        await release_lock()
        raise


# nnkienn: không nhận câu hỏi nếu chưa chọn đồng ý riêng cho đánh giá chưa hữu ích
class CoachFeedback(BaseModel):
    model_config = ConfigDict(extra="forbid")
    feedback: Literal["up", "down"]
    share_question: StrictBool = False
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)
    ] | None = None

    # nnkienn: chỉ gửi đúng câu hỏi khi có đồng ý, không đính kèm lịch sử
    @model_validator(mode="after")
    def check_attachment(self) -> Self:
        if self.share_question != (self.question is not None) or (
            self.share_question and self.feedback != "down"
        ):
            raise ValueError("Bạn kiểm tra lại lựa chọn gửi kèm câu hỏi nhé.")
        return self


# nnkienn: chỉ cho đánh giá câu trả lời do phiên của chính hồ sơ nhận
@router.post("/messages/{call_id}/feedback", operation_id="rateCoachAnswer", status_code=204)
async def rate_answer(
    call_id: UUID, payload: CoachFeedback, actor: CurrentActor, request: Request,
) -> None:
    authorize(actor, "chat", actor.profile_id)
    async with request.app.state.session_factory.begin() as db:
        await save_feedback(db, actor.profile_id, call_id, payload.feedback, payload.question)
