import assert from "node:assert/strict";
import { test } from "node:test";
import { FitApiError, waterProgressData } from "../src/api/client.ts";

// nnkienn: bắt phản hồi API cũ trước khi Tổng quan dùng danh sách cốc
test("accepts current water progress and rejects a legacy response", () => {
  const legacy = { day: "2026-12-06", total_ml: 400, total: 1, entries: [] };
  const current = { ...legacy, goal_ml: 2000, glass_ml: 250, remaining_ml: 1600, glasses_ml: [250, 150, 0, 0, 0, 0, 0, 0] };
  const response = new Response();
  const message = "Water progress unavailable";

  assert.equal(waterProgressData({ data: current, response }, message), current);
  assert.throws(() => waterProgressData({ data: legacy, response }, message),
    error => error instanceof FitApiError && error.status === 502 && error.message === message);
});
