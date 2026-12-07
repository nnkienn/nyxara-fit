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
  const channels = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(component => component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

// nnkienn: kiểm tra lựa chọn cũ và độ tương phản nút ở tất cả bảng màu
test("appearance preserves legacy light/dark preferences and uses one legible brand palette", () => {
  assert.deepEqual(parseAppearance("dark:plum"), { mode: "dark" });
  assert.deepEqual(parseAppearance("light:blue"), { mode: "light" });
  assert.deepEqual(parseAppearance("invalid:invalid"), { mode: "system" });
  for (const mode of ["light", "dark"]) {
    const theme = appearanceTheme(mode);
    assert.equal(theme.accent, mode === "light" ? "#d0e0f7" : "#304c71");
    assert.ok(theme.buttonIconSize >= 44);
    assert.ok(theme.buttonHeight >= 44);
    assert.ok(theme.buttonLargeHeight >= 56);
    for (const [fg, bg, minimum] of [
      [theme.accentText, theme.accent, 7],
      [theme.text, theme.hero, 7], [theme.text, theme.background, 7],
      [theme.muted, theme.raised, 4.5], [theme.primaryStrong, theme.raised, 7],
      [theme.inputBorder, theme.surface, 3], [theme.inputBorder, theme.raised, 3],
      [theme.progress, theme.border, 3], [theme.primary, theme.surface, 4.5],
      [theme.primaryText, theme.primary, 7], [theme.primaryText, theme.primaryPressed, 7],
      [theme.danger, theme.dangerSurface, 7], [theme.danger, theme.dangerPressed, 7],
      [theme.primaryStrong, theme.soft, 7],
      [theme.primaryText, theme.primaryStrong, 7], [theme.text, theme.surface, 7],
    ]) {
      const levels = [luminance(fg), luminance(bg)];
      const contrast = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
      assert.ok(contrast >= minimum, `contrast ${mode} for ${fg} on ${bg}: ${contrast}`);
    }
  }
});
