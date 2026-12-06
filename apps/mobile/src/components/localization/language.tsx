import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Pressable } from "react-native";
import { Text } from "@/components/ui/typography";
import { interfaceCopy, languageNames, theme, type Locale } from "@nyxara-fit/shared";

const preference = "nyxara-fit.language";
const LanguageContext = createContext<{ locale: Locale; changeLanguage: (locale: Locale) => Promise<void> } | null>(null);

// nnkienn: đọc lựa chọn trên thiết bị trước khi mở giao diện
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>();
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(preference).then((saved) => {
      if (active) setLocale(saved === "en" ? "en" : "vi");
    }).catch(() => { if (active) setLocale("vi"); });
    return () => { active = false; };
  }, []);

  // nnkienn: lưu lựa chọn theo thứ tự và báo lỗi nếu thiết bị không ghi được
  async function changeLanguage(next: Locale) {
    if (next === locale || saving.current) return;
    saving.current = true;
    try {
      await SecureStore.setItemAsync(preference, next);
      setLocale(next);
    } catch {
      Alert.alert(interfaceCopy(locale ?? "vi").t.error);
    } finally {
      saving.current = false;
    }
  }

  return locale && <LanguageContext.Provider value={{ locale, changeLanguage }}>
    {children}
  </LanguageContext.Provider>;
}

// nnkienn: đổi ngôn ngữ giao diện mà không mở lại màn hình hiện tại
export function useLanguage() {
  const language = useContext(LanguageContext);
  if (!language) throw new Error("LanguageProvider is required");
  return { ...language, ...interfaceCopy(language.locale) };
}

// nnkienn: cho phép đổi ngôn ngữ ngay trên thanh điều hướng native
export function LanguageSwitch() {
  const { locale, changeLanguage } = useLanguage();
  const next = locale === "vi" ? "en" : "vi";
  return <Pressable accessibilityRole="button" accessibilityLabel={languageNames[next]}
    onPress={() => void changeLanguage(next)}
    style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 3 }}>
    {(["vi", "en"] as const).map((option) => <Text key={option} style={{
      paddingHorizontal: 7, paddingVertical: 5, borderRadius: 5, overflow: "hidden",
      backgroundColor: locale === option ? theme.soft : "transparent",
      color: locale === option ? theme.primaryStrong : theme.muted, fontWeight: "700",
    }}>{option.toUpperCase()}</Text>)}
  </Pressable>;
}
