import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStringParam } from "../src/components/navigation/route-param.ts";

// nnkienn: kiểm tra tham số thiếu, sai kiểu hoặc có nhiều giá trị
test("route params accept one nonempty string and enforce allowed shortcuts", () => {
  assert.equal(parseStringParam("bodyweight-squat"), "bodyweight-squat");
  for (const value of [undefined, null, 1, "", "  ", ["bodyweight-squat"], ["meal", "water"]]) {
    assert.equal(parseStringParam(value), undefined);
  }
  assert.equal(parseStringParam("meal", ["meal"]), "meal");
  assert.equal(parseStringParam("water", ["meal"]), undefined);
  assert.equal(parseStringParam("water", ["meal", "water", "weight"]), "water");
});
