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

// nnkienn: phối xanh phấn với các lớp nền xanh than trong chế độ tối
export function appearanceTheme(mode: "light" | "dark"): FitTheme {
  if (mode === "light") return theme;
  return {
    ...theme,
    background: "#101827", surface: "#192537", raised: "#202e43",
    text: "#eef4ff", muted: "#b5c2d6", border: "#34445b", surfaceBorder: "#283951",
    inputBorder: "#7f92ad", primary: "#a9c9f2", primaryStrong: "#cfdef5", primaryText: "#101827",
    primaryPressed: "#c4dcf9", accent: "#304c71", accentOutline: "#4b658b", accentText: "#eff6ff",
    progress: "#7babe2", soft: "#23354f", hero: "#202f46",
    danger: "#ffc4a3", dangerSurface: "#432d28", dangerPressed: "#4e342b",
  };
}
