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
const { recognizedItem, quotedMealItem, photoRange } = await import("../../../packages/shared/src/nutrition.ts");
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

  const item = quotedMealItem({ draft_source: "ai_estimate", item: { estimate_id: "estimate-1" } }, 125);
  const picked = { item, display: { name: suggestion.name, amount: 125, unit: "g" } };
  assert.deepEqual(recognizedItem({ ...choice, picked }, "g").item,
    { source: "ai_estimate", estimate_id: "estimate-1", amount: 125 });

  const dish = { ...choice, dish: { id: "xoi", name_vi: "Xôi" }, amount: "1,5" };
  assert.equal(recognizedItem(dish, "g"), undefined);
  const alternative = recognizedItem({ ...dish, portion: { size: "small", unit: "gói" } }, "g");
  assert.equal(alternative.item.dish_id, "xoi");
  assert.deepEqual(alternative.display, { name: "Xôi", amount: 1.5, unit: "gói" });
});

// nnkienn: dùng đúng gram, cỡ và khoảng từ API khi một ảnh có cả món kho lẫn món lạ
test("photo selections keep the server portion and calorie range", () => {
  const selection = { dish_id: "trung-chien", size: "medium", quantity: 2, portion_factor: 1.25, options: ["it-dau"] };
  const suggestion = {
    name: "Trứng chiên",
    dish_id: selection.dish_id,
    amount_g: 130,
    photo: { selection, range: { min_kcal: 170, max_kcal: 290 } },
  };
  assert.equal(recognizedItem({ suggestion, id: "", amount: "99" }, "g"), undefined);
  const choice = recognizedItem({ suggestion, id: "", amount: "2" }, "g");
  assert.deepEqual(choice.item, { ...selection, source: "dish" });
  assert.deepEqual(choice.display, { name: "Trứng chiên", amount: 130, unit: "g" });
  assert.equal(photoRange(suggestion, {
    nutrition: { photo: { range: "AI ước tính khoảng {range}" } }, plan: { calorieUnit: "kcal" },
  }, "vi"), "AI ước tính khoảng 170–290 kcal");
  assert.deepEqual(quotedMealItem({ draft_source: "photo_estimate", item: {}, photo_estimate_id: "photo-1" }, 120),
    { source: "photo_estimate", estimate_id: "photo-1", amount: 120 });
});
