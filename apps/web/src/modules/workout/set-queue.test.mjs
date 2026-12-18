import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// nnkienn: Node đọc đường dẫn nội bộ của gói dùng chung
const hooks = registerHooks({
  // nnkienn: ghép đuôi TypeScript cho import tương đối
  resolve(name, context, next) {
    return next(context.parentURL?.includes("/packages/shared/src/") && name.startsWith(".") && !name.endsWith(".ts")
      ? name + ".ts" : name, context);
  },
});
const { clearLocalWorkout, queuedKeys, sendSet, syncSets } = await import("../../../../../packages/shared/src/set-queue.ts");
hooks.deregister();

// nnkienn: kiểm tra thứ tự, cô lập hồ sơ, UUID, lỗi mạng và xung đột
test("retry only the current profile, once, in order", async () => {
  const entries = new Map();
  const store = {
    keys: () => [...entries.keys()], set: entries.set.bind(entries),
    get: entries.get.bind(entries), remove: entries.delete.bind(entries),
  };
  const sent = [];
  let status;
  const api = {
    // nnkienn: mô phỏng mất phản hồi, từ chối nghiệp vụ và lần ghi thành công
    async POST(_, { body }) {
      sent.push(body.client_id);
      if (!status) throw new TypeError("offline");
      return { response: new Response(null, { status }), data: {} };
    },
  };
  const body = { action: "record_set", plan_id: "plan", day: "2026-12-14", revision: 1, seconds: 15 };
  await sendSet(api, store, "a", body, "first");
  await sendSet(api, store, "b", body, "other");
  await sendSet(api, store, "a", { ...body, revision: 3 }, "second");
  assert.equal(await syncSets(api, store, "a"), "waiting");
  status = 409;
  assert.equal(await syncSets(api, store, "a"), "conflict");
  await assert.rejects(sendSet(api, store, "a", body, "rejected"));
  assert.equal(queuedKeys(store, "a").length, 2);
  sent.length = 0;
  status = 200;
  await Promise.all([syncSets(api, store, "a"), syncSets(api, store, "a")]);
  assert.deepEqual(sent, ["first", "second"]);
  assert.equal(entries.size, 1);
  assert.equal(queuedKeys(store, "b").length, 1);
  entries.set("fit-activity:b:started_at", "123");
  entries.set("fit-activity:a:started_at", "456");
  clearLocalWorkout(store, "b");
  assert.deepEqual([...entries.keys()], ["fit-activity:a:started_at"]);
});
