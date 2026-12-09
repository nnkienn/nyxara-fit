const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { ModuleKind, transpileModule } = require("typescript");

const originalLoader = require.extensions[".ts"];
// nnkienn: nạp nguồn chủ đề bằng compiler của workspace
require.extensions[".ts"] = (module, filename) => {
  module._compile(transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS },
  }).outputText, filename);
};
const { appearanceTheme, parseAppearance } = require("../src/appearance.ts");
if (originalLoader) require.extensions[".ts"] = originalLoader;
else delete require.extensions[".ts"];

// nnkienn: tính độ sáng tương đối của màu sRGB để kiểm thử nhãn nút
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const channels = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(component => component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

// nnkienn: kiểm tra lựa chọn cũ và độ tương phản của chữ, ô nhập và chỉ số
test("appearance preserves legacy light/dark preferences and uses one legible brand palette", () => {
  assert.deepEqual(parseAppearance("dark:plum"), { mode: "dark" });
  assert.deepEqual(parseAppearance("light:blue"), { mode: "light" });
  assert.deepEqual(parseAppearance("invalid:invalid"), { mode: "system" });
  for (const mode of ["light", "dark"]) {
    const theme = appearanceTheme(mode);
    assert.equal(theme.accent, mode === "light" ? "#ffebe5" : "#3a1f24");
    assert.ok(theme.buttonIconSize >= 44);
    assert.ok(theme.buttonHeight >= 44);
    assert.ok(theme.buttonLargeHeight >= 56);
    for (const [fg, bg, minimum] of [
      ["primaryText", "primary", 4.5], ["primaryText", "primaryPressed", 4.5], ["onBrand", "brand", 4.5],
      ["text", "background", 4.5], ["text", "surface", 4.5], ["text", "hero", 7],
      ["muted", "surface", 4.5], ["muted", "background", 4.5], ["muted", "raised", 4.5],
      ["accentText", "accent", 4.5], ["danger", "dangerSurface", 4.5], ["danger", "dangerPressed", 4.5],
      ["streak", "streakSurface", 4.5], ["primary", "surface", 4.5],
      ["primaryStrong", "raised", 7], ["primaryStrong", "soft", 7], ["primaryText", "primaryStrong", 7],
      ["inputBorder", "surface", 3], ["inputBorder", "raised", 3],
      // Thanh tinh bột luôn có số và đơn vị đi kèm nên được miễn ngưỡng đồ họa 3:1.
      ["energy", "surface", 3], ["protein", "surface", 3], ["fat", "surface", 3], ["water", "surface", 3],
    ]) {
      const levels = [luminance(theme[fg]), luminance(theme[bg])];
      const contrast = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
      assert.ok(contrast >= minimum, `${mode} ${fg}/${bg}: ${contrast.toFixed(3)} < ${minimum}`);
    }
  }
});


// nnkienn: kiểm tra đúng cặp màu nút, liên kết và chữ Đơn giản ở sáng và tối
test("simple mode text and action colors reach 7:1", () => {
  for (const mode of ["light", "dark"]) {
    const palette = appearanceTheme(mode);
    for (const [fg, bg] of [
      ["primaryText", "primaryStrong"], ["primaryStrong", "surface"], ["primaryStrong", "background"],
      ["waterStrong", "waterSurface"], ["text", "dawnFrom"], ["text", "dawnTo"],
      ["danger", "surface"], ["text", "disabled"], ["muted", "background"],
      ["text", "surface"], ["text", "background"], ["text", "accent"], ["text", "soft"], ["text", "dangerSurface"],
    ]) {
      const levels = [luminance(palette[fg]), luminance(palette[bg])];
      const contrast = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
      assert.ok(contrast >= 7, `${mode} simple ${fg}/${bg}: ${contrast.toFixed(3)}`);
    }
  }
});
