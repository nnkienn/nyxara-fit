import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { filterFaqItems, normalizeQuery } from "../src/modules/public-docs/faq-filter.ts";

// nnkienn: Node đọc import tương đối trong shared như trình đóng gói của web và Expo
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(context.parentURL?.includes("/packages/shared/src/") && name.startsWith(".") && !name.endsWith(".ts")
      ? name + ".ts" : name, context);
  },
});
const { interfaceCopy } = await import("../../../packages/shared/src/copy/english.ts");
hooks.deregister();

function collectStrings(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(collectStrings);
  return [];
}

// nnkienn: kiểm tra tìm kiếm không dấu tiếng Việt và lọc nhóm cho trang FAQ
test("faq filter matches diacritic-insensitive Vietnamese queries and categories", () => {
  const { items } = interfaceCopy("vi").t.entry.faqHub;
  assert.equal(normalizeQuery("Xóa Tài Khoản Đã Gỡ"), "xoa tai khoan da go");

  const deleteMatches = filterFaqItems(items, "all", "xoa tai khoan");
  assert.ok(deleteMatches.some(item => item.id === "delete-account-how"));

  const privacyOnly = filterFaqItems(items, "privacy", "");
  assert.ok(privacyOnly.length > 0);
  assert.ok(privacyOnly.every(item => item.category === "privacy"));

  const empty = filterFaqItems(items, "all", "khong-ton-tai-xyz-999");
  assert.equal(empty.length, 0);
});

// nnkienn: đảm bảo 4 tab công khai đáp ứng quy định nền tảng, không có gạch ngang dài hay từ y tế cấm
test("public docs copy satisfies platform compliance and copy rules in VI and EN", () => {
  const forbiddenMedical = ["chẩn đoán", "điều trị", "bác sĩ ai", "thay thế bác sĩ"];

  for (const locale of ["vi", "en"]) {
    const { t } = interfaceCopy(locale);
    const docsStrings = [
      ...collectStrings(t.legal),
      ...collectStrings(t.entry.gettingStarted),
      ...collectStrings(t.entry.faqHub),
      ...collectStrings(t.entry.faqs),
    ];

    for (const text of docsStrings) {
      assert.ok(!text.includes("—"), `Unexpected em dash in ${locale}: ${text.slice(0, 60)}`);
      const lower = text.toLowerCase();
      for (const banned of forbiddenMedical) {
        assert.ok(!lower.includes(banned), `Forbidden medical phrase "${banned}" in ${locale}`);
      }
    }

    const privacyText = collectStrings(t.legal.privacy).join(" ");
    assert.match(privacyText, /91\/2025\/QH15/);
    assert.match(privacyText, /356\/2025\/NĐ-CP/);
    assert.match(privacyText, /Limited Use/);
    assert.match(privacyText, /Sign in with Apple/);
    assert.match(privacyText, /\/delete-account/);
    assert.match(privacyText, /\/deletion-status/);
    assert.match(privacyText, /18/);

    const termsText = collectStrings(t.legal.terms).join(" ");
    assert.match(termsText, /18/);
    assert.match(termsText, /115/);
    assert.match(termsText, /App Store/);
    assert.match(termsText, /Google Play/);
  }
});
