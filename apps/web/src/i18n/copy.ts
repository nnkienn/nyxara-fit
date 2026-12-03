import { useLocale } from "next-intl";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
  }
}

// nnkienn: đọc bộ từ khóa dùng chung với Expo theo ngôn ngữ của trang
export function useFitCopy() {
  const locale = useLocale();
  return { locale, ...interfaceCopy(locale) };
}
