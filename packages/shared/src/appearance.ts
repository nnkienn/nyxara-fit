import { theme } from "./theme";

export const appearanceKey = "nyxara-fit.appearance";
export const appearanceModes = ["system", "light", "dark"] as const;
export type AppearanceMode = typeof appearanceModes[number];
export type Appearance = { mode: AppearanceMode };
export type FitTheme = { [K in keyof typeof theme]: typeof theme[K] extends string ? string : number };
export const defaultAppearance: Appearance = { mode: "system" };

// nnkienn: giữ chế độ sáng tối của các thiết bị đã lưu theo dạng mode:accent
export function parseAppearance(saved?: string | null): Appearance {
  const mode = saved?.split(":", 1)[0];
  return { mode: appearanceModes.find(option => option === mode) ?? defaultAppearance.mode };
}

// nnkienn: dùng bảng màu Bình minh trên nền xanh than trong chế độ tối
export function appearanceTheme(mode: "light" | "dark"): FitTheme {
  if (mode === "light") return theme;
  return {
    ...theme,
    background: "#0f1522", surface: "#182133", raised: "#1f2a3f",
    text: "#f3f1ee", muted: "#b9bfcc", border: "#2a3448", surfaceBorder: "#232d40",
    inputBorder: "#8a93a6", primary: "#ff8a73", primaryStrong: "#ffb3a3", primaryText: "#2b0b06",
    primaryPressed: "#ffb3a3", accent: "#3a1f24", accentOutline: "#5c3038", accentText: "#ffd4ca",
    progress: "#ff8a73", soft: "#1d2236", hero: "#2a1f2c",
    danger: "#ff8a80", dangerSurface: "#3a1d1b", dangerPressed: "#4a2522",
    energy: "#ff7a62", protein: "#6cb4ff", carbs: "#f5a25d", fat: "#f2cf6b",
    water: "#6cb4ff", waterSurface: "#132a45", track: "#2a3448", streak: "#ffb38f", streakSurface: "#3a2219",
    primaryBright: "#ff8a73", pink: "#ff9aa5", waterStrong: "#9fd0ff", waterSoft: "#24446a", disabled: "#2a3448",
    dawnFrom: "#3a1f24", dawnMid: "#1d2236", dawnTo: "#132a45",
  };
}
