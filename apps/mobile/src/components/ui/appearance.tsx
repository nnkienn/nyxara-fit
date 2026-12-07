import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { appearanceKey, appearanceTheme, defaultAppearance, parseAppearance,
  type Appearance, type FitTheme } from "@nyxara-fit/shared";

const AppearanceContext = createContext<{
  value: Appearance; theme: FitTheme; dark: boolean; change: (next: Appearance) => Promise<boolean>;
} | null>(null);

// nnkienn: lưu chủ đề trên máy và áp dụng cho cây giao diện native
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [value, setValue] = useState<Appearance>();
  const saving = useRef(false);
  const appearance = value ?? defaultAppearance;
  const mode = appearance.mode === "system" ? scheme === "dark" ? "dark" : "light" : appearance.mode;
  const theme = useMemo(() => appearanceTheme(mode), [mode]);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(appearanceKey).then(value => {
      if (active) setValue(parseAppearance(value));
    }, () => { if (active) setValue(defaultAppearance); });
    return () => { active = false; };
  }, []);

  // nnkienn: ghi lựa chọn theo thứ tự để đổi nhanh không làm lệch trạng thái
  async function change(next: Appearance) {
    if (saving.current) return true;
    saving.current = true;
    try {
      await SecureStore.setItemAsync(appearanceKey, next.mode);
      setValue(next);
      return true;
    } catch { return false; }
    finally { saving.current = false; }
  }

  return value && <AppearanceContext.Provider value={{ value, theme, dark: mode === "dark", change }}>{children}</AppearanceContext.Provider>;
}

// nnkienn: cung cấp màu đã chọn cho các màn và thành phần dùng chung
export function useFitAppearance() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) throw new Error("AppearanceProvider is required");
  return appearance;
}

// nnkienn: dựng lại StyleSheet khi màu chung thay đổi
export function useThemeStyle<T>(create: (theme: FitTheme) => T) {
  const { theme } = useFitAppearance();
  return useMemo(() => create(theme), [create, theme]);
}
