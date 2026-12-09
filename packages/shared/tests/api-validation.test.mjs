import assert from "node:assert/strict";
import { test } from "node:test";
import { apiData, FitApiError } from "../src/api/client.ts";

// nnkienn: giữ thông báo nghiệp vụ dạng chuỗi và không gán lỗi trường khi thiếu loc
test("preserves domain error detail", () => {
  assert.throws(() => apiData({ response: new Response(null, { status: 400 }), error: { detail: "Invalid code" } }),
    error => error instanceof FitApiError && error.message === "Invalid code" && error.fields.length === 0);
});

// nnkienn: chỉ trả phần tử loc cuối cùng, không giữ giá trị đầu vào hay thông báo thô
test("extracts unique validation fields from FastAPI detail", () => {
  const response = new Response(null, { status: 422 });
  const detail = [
    { loc: ["body", "email"], msg: "Invalid email" }, { loc: ["body", "password"], msg: "Too short" },
    { loc: ["body", "email"] }, { loc: ["body", "items", 3] }, { loc: [] }, { loc: "invalid" }, null,
  ];
  assert.throws(() => apiData({ response, error: { detail } }), error => {
    assert.ok(error instanceof FitApiError);
    assert.equal(error.status, 422);
    assert.equal(error.message, "");
    assert.deepEqual(error.fields, ["email", "password", 3]);
    return true;
  });
});
