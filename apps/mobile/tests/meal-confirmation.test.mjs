import assert from "node:assert/strict";
import { test } from "node:test";
import { mealWarningText, writeMeal } from "../../../packages/shared/src/meal-confirmation.ts";
import { standard } from "../../../packages/shared/src/copy/standard.ts";

test("keeps the exact meal and client ID when retrying an accepted 409", async () => {
  const body = { client_id: "same-client-id", photo_review_id: "same-photo-id", items: [{ dish_id: "pho", quantity: 5 }] };
  const writes = [];
  const warnings = [
    { code: "portion_out_of_range", item_index: 0, value: 5, minimum: 0.25, maximum: 4 },
    { code: "day_over_5000", item_index: null, value: 5500, maximum: 5000 },
  ];
  const seen = new Set();
  // nnkienn: mô phỏng lỗi 409 và ghi lại các lần gửi để kiểm payload
  const write = async confirm_unusual => {
    writes.push({ ...body, confirm_unusual });
    if (!confirm_unusual) throw { status: 409, body: { code: "meal_confirmation_required", warnings } };
    return "saved";
  };
  assert.equal(await writeMeal(write, async () => false), undefined);
  assert.equal(writes.length, 1);
  const saved = await writeMeal(write, async parsed => {
    const text = mealWarningText(parsed, [{ name: "Phở bò", amount: 5, unit: "tô" }], standard, "vi");
    assert.match(text, /Phở bò \(5 tô\): 5 lần khẩu phần thường, nhiều hơn 4 lần/);
    assert.match(text, /Tổng trong ngày.*kcal/);
    assert.doesNotMatch(mealWarningText(parsed, [{ name: "Phở bò" }], standard, "vi", true), /kcal/);
    return true;
  }, seen);
  assert.equal(saved, "saved");
  assert.deepEqual(writes.at(-1), { ...body, confirm_unusual: true });
  await writeMeal(write, async () => assert.fail("the same warning was already accepted"), seen);
  await assert.rejects(writeMeal(async () => { throw { status: 409, body: { code: "other" } }; }, async () => true),
    error => error.body.code === "other");
});
