import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Text } from "@/components/ui/typography";
import { ButtonSurface } from "@/components/ui/primitives";
import { interfaceCopy, languageNames, type Locale } from "@nyxara-fit/shared";
import { apiUrl, nativeApi, storedSession } from "@/client/api";
import { useFitAppearance } from "@/components/ui/appearance";

const preference = "nyxara-fit.language";
const LanguageContext = createContext<{
  locale: Locale; languageError: boolean; changeLanguage: (locale: Locale) => Promise<void>;
} | null>(null);

// nnkienn: đọc lựa chọn trên thiết bị trước khi mở giao diện
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>();
  const [languageError, setLanguageError] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(preference).then((saved) => {
      if (active) setLocale(saved === "en" ? "en" : "vi");
    }).catch(() => { if (active) setLocale("vi"); });
    return () => { active = false; };
  }, []);

  // nnkienn: lưu lựa chọn trên thiết bị và đồng bộ ngôn ngữ hồ sơ lên backend khi đã đăng nhập
  async function changeLanguage(next: Locale) {
    if (next === locale || saving.current) return;
    saving.current = true;
    setLanguageError(false);
    try {
      await SecureStore.setItemAsync(preference, next);
      setLocale(next);
      if (apiUrl) {
        void storedSession().then(session => {
          if (!session) return;
          return nativeApi.PATCH("/profiles/{profile_id}", {
            params: { path: { profile_id: session.profile_id } },
            body: { locale: next },
          });
        }).catch(() => undefined);
      }
    } catch {
      setLanguageError(true);
    } finally {
      saving.current = false;
    }
  }

  return locale && <LanguageContext.Provider value={{ locale, languageError, changeLanguage }}>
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
  const { theme } = useFitAppearance();
  const { locale, changeLanguage } = useLanguage();
  const next = locale === "vi" ? "en" : "vi";
  return <ButtonSurface accessibilityLabel={languageNames[next]}
    onPress={() => void changeLanguage(next)}
    style={{ minHeight: theme.buttonIconSize, flexDirection: "row", alignItems: "center", gap: 3 }}>
    {(["vi", "en"] as const).map((option) => <Text key={option} style={{
      paddingHorizontal: 7, paddingVertical: 5, borderRadius: 5, overflow: "hidden",
      backgroundColor: locale === option ? theme.soft : "transparent",
      color: locale === option ? theme.primaryStrong : theme.muted, fontWeight: "700",
    }}>{option.toUpperCase()}</Text>)}
  </ButtonSurface>;
}
