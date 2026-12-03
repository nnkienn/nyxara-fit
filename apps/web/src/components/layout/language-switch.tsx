"use client";

import { languageNames, type Locale } from "@nyxara-fit/shared";
import { Link, usePathname } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { routing } from "@/i18n/routing";

// nnkienn: hiện hai lựa chọn rõ ràng và giữ cùng trang khi đổi ngôn ngữ
export function LanguageSwitch({ paths }: { paths?: Record<Locale, string> }) {
  const { locale } = useFitCopy();
  const pathname = usePathname();
  return <div className="language-switch">
    {routing.locales.map(language => {
      if (language === locale) return <span key={language} data-active="true" aria-current="true"
        lang={language} aria-label={languageNames[language]}>{language.toUpperCase()}</span>;
      const href = paths ? paths[language].replace(/^\/en(?=\/|$)/, "") || "/" : pathname;
      return <Link key={language} href={href} locale={language} hrefLang={language}
        lang={language} aria-label={languageNames[language]}>{language.toUpperCase()}</Link>;
    })}
  </div>;
}
