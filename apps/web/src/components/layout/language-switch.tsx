import Link from "next/link";
import { languageNames, type Locale } from "@nyxara-fit/shared";

// nnkienn: chuyển sang đúng nội dung tương ứng và công bố ngôn ngữ của liên kết
export function LanguageSwitch({ locale, paths }: { locale: Locale; paths: Record<Locale, string> }) {
  const next = locale === "vi" ? "en" : "vi";
  return <Link href={paths[next]} className="language-switch"
    aria-label={languageNames[next]} hrefLang={next} lang={next}>
    <span data-active={locale === "vi"} aria-hidden="true">VI</span>
    <span data-active={locale === "en"} aria-hidden="true">EN</span>
  </Link>;
}
