import assert from "node:assert/strict";
import { test } from "node:test";
import { createFitApi, sendCoachFeedback, sendCoachMessage } from "../../../packages/shared/src/api/client.ts";

// nnkienn: đọc UTF-8 cắt giữa ký tự và lấy lại kết quả cùng mã khi luồng bị ngắt
test("coach displays checked chunks and replays the same operation after a disconnect", async () => {
  const body = { message: "Uống một ly nước", operation_id: "4fdd4edc-b9db-4970-9d74-7c21f7e2de77" };
  const answer = { status: "answered", message: "Mình ghi rồi nha." };
  const transcript = [];
  const requests = [];
  const stream = new TextEncoder().encode('{"type":"text","text":"Mình"}\n{"type":"text","text":" ghi"}\n');
  const api = createFitApi("https://api.example", async request => {
    requests.push(await request.json());
    if (requests.length === 1) {
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(stream.slice(0, 25));
          controller.enqueue(stream.slice(25));
          controller.close();
        },
      }), { headers: { "Content-Type": "application/x-ndjson" } });
    }
    return Response.json(answer);
  });
  assert.deepEqual(await sendCoachMessage(api, body, part => transcript.push(part)), answer);
  assert.deepEqual(transcript, ["Mình", "Mình ghi"]);
  assert.deepEqual(requests, [body, body]);
});

// nnkienn: nhận sự kiện progress có tên bước thật trước text và answer, giữ tương thích client cũ
test("coach forwards real progress step events before checked text and answer", async () => {
  const body = { message: "Ăn 1 tô phở bò" };
  const answer = { status: "review", message: "Mình để 1 tô phở bò · 440 kcal vào bản nháp rồi." };
  const steps = [];
  const transcript = [];
  const payload = [
    JSON.stringify({ type: "progress", step: "Mình đang tra món…" }),
    JSON.stringify({ type: "text", text: answer.message }),
    JSON.stringify({ type: "answer", answer }),
  ].join("\n") + "\n";
  const api = createFitApi("https://api.example", async () => new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(payload));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson" } },
  ));
  assert.deepEqual(
    await sendCoachMessage(api, body, part => transcript.push(part), step => steps.push(step)),
    answer,
  );
  assert.deepEqual(steps, ["Mình đang tra món…"]);
  assert.deepEqual(transcript, [answer.message]);
  // Client cũ không truyền onProgress vẫn đọc được bình thường.
  assert.deepEqual(await sendCoachMessage(api, body, () => {}), answer);
});

// nnkienn: kiểm hợp đồng gửi kèm và rút lại câu hỏi trên client dùng chung
test("feedback attaches only the question shared with a down vote", async () => {
  const requests = [];
  const api = createFitApi("https://api.example", async request => {
    assert.equal(request.url, "https://api.example/coach/messages/answer-id/feedback");
    requests.push(await request.json());
    return new Response(null, { status: 204 });
  });
  await sendCoachFeedback(api, "answer-id", "down");
  await sendCoachFeedback(api, "answer-id", "down", "Câu hỏi mẫu");
  await sendCoachFeedback(api, "answer-id", "up", "Câu hỏi mẫu");
  assert.deepEqual(requests, [
    { feedback: "down", share_question: false },
    { feedback: "down", share_question: true, question: "Câu hỏi mẫu" },
    { feedback: "up", share_question: false },
  ]);
});
