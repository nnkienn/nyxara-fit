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

// nnkienn: dùng teal và coral trên nền trung tính trong chế độ tối
export function appearanceTheme(mode: "light" | "dark"): FitTheme {
  if (mode === "light") return theme;
  return {
    ...theme,
    background: "#0b0f14", surface: "#151b22", raised: "#1c232c",
    text: "#f3f5f7", muted: "#8b95a3", border: "#262e38", surfaceBorder: "#1f2630",
    inputBorder: "#6b7583", primary: "#2dd4bf", primaryStrong: "#5eead4", primaryText: "#04211d",
    primaryPressed: "#5eead4", accent: "#12312c", accentOutline: "#1f4a43", accentText: "#ccf3ec",
    progress: "#2dd4bf", soft: "#132522", hero: "#132522",
    danger: "#ff8a80", dangerSurface: "#3a1d1b", dangerPressed: "#4a2522",
    energy: "#ff6b57", protein: "#ff7a95", carbs: "#f5b83d", fat: "#9b8cff",
    water: "#4fb0ff", waterSurface: "#1d3041", track: "#262e38", streak: "#ffb38f", streakSurface: "#3a2219",
    brand: "#0d5f55", onBrand: "#ffffff", brandTrack: "#ffffff38",
  };
}
