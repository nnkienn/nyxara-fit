import assert from "node:assert/strict";
import { test } from "node:test";
import { createFitApi, sendCoachMessage } from "../../../packages/shared/src/api/client.ts";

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
