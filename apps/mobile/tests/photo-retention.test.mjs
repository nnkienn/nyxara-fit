import test from "node:test";
import assert from "node:assert/strict";
import { photosToRemove } from "../src/modules/journal/services/photo-retention.ts";

test("prunes expired and missing files before enforcing the photo queue limit", () => {
  const now = Date.UTC(2026, 11, 10);
  const entries = [
    { id: "expired", created: now - 7 * 86400_000, exists: true },
    ...Array.from({ length: 21 }, (_, index) => ({ id: String(index), created: now, exists: true })),
    { id: "missing", created: now, exists: false },
  ];

  assert.deepEqual(photosToRemove(entries, now), ["expired", "0", "missing"]);
});
