"use client";

import { languageNames, type Locale } from "@nyxara-fit/shared";
import { getPathname, usePathname } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { routing } from "@/i18n/routing";
import { HeaderDropdown } from "./header-dropdown";
import { NavIcon } from "./nav-icon";

// nnkienn: hiện hai lựa chọn rõ ràng và giữ cùng trang khi đổi ngôn ngữ
export function LanguageSwitch({ paths, full = false }: { paths?: Record<Locale, string>; full?: boolean }) {
  const { locale, t } = useFitCopy();
  const pathname = usePathname();

  // nnkienn: đổi ngôn ngữ bằng điều hướng tài liệu để màu đã lưu được áp dụng trước khi vẽ
  function choices(className?: string, close?: () => void) {
    return routing.locales.map(language => {
      const label = languageNames[language];
      if (language === locale) return <span key={language} className={className}
        data-active="true" aria-current="true" lang={language}>
        {label}{!full && <NavIcon name="check" />}
      </span>;
      const href = paths ? paths[language].replace(/^\/en(?=\/|$)/, "") || "/" : pathname;
      return <a key={language} className={className} href={getPathname({ href, locale: language, forcePrefix: true })}
        hrefLang={language} lang={language} onClick={close}>{label}</a>;
    });
  }

  if (full) return <div className="language-switch" role="group" aria-label={t.settings.language}>{choices()}</div>;

  return <HeaderDropdown label={`${t.settings.language} (${languageNames[locale]})`}
    trigger={<><span className="header-language-icon"><NavIcon name="globe" /></span>
      <span aria-hidden="true">{locale.toUpperCase()}</span></>}>
    {close => choices("header-dropdown-option", close)}
  </HeaderDropdown>;
}
