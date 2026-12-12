import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// nnkienn: cho Node đọc các import TypeScript tương đối của shared như trình đóng gói
const hooks = registerHooks({
  // nnkienn: chỉ thêm đuôi cho đường dẫn nội bộ thiếu phần mở rộng
  resolve(name, context, next) {
    return next(name.startsWith(".") && !name.endsWith(".ts") ? name + ".ts" : name, context);
  },
});
const { recognizedItem, quotedMealItem } = await import("../../../packages/shared/src/nutrition.ts");
hooks.deregister();

// nnkienn: món có ứng viên vẫn cần chọn, nhãn cảnh báo luôn đi cùng nguồn đã chọn
test("recognition keeps candidate, estimate and dish portions distinct", () => {
  const suggestion = { name: "Món lạ", quantity: 1, candidates: [{ id: "chuoi", label: { name: "Chuối" } }] };
  const choice = { suggestion, id: "", amount: "150" };
  assert.equal(recognizedItem(choice, "g"), undefined);
  assert.equal(recognizedItem({ ...choice, id: "chuoi", amount: "" }, "g"), undefined);
  const candidate = recognizedItem({ ...choice, id: "chuoi" }, "g");
  assert.equal(candidate.item.food_id, "chuoi");
  assert.deepEqual(candidate.display, { name: "Chuối", amount: 150, unit: "g" });

  const item = quotedMealItem({ item: { estimate_id: "estimate-1" } }, 125);
  const picked = { item, display: { name: suggestion.name, amount: 125, unit: "g" } };
  assert.deepEqual(recognizedItem({ ...choice, picked }, "g").item,
    { source: "ai_estimate", estimate_id: "estimate-1", amount: 125 });

  const dish = { ...choice, dish: { id: "xoi", name_vi: "Xôi" }, amount: "1,5" };
  assert.equal(recognizedItem(dish, "g"), undefined);
  const alternative = recognizedItem({ ...dish, portion: { size: "small", unit: "gói" } }, "g");
  assert.equal(alternative.item.dish_id, "xoi");
  assert.deepEqual(alternative.display, { name: "Xôi", amount: 1.5, unit: "gói" });
});
