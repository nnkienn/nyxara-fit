"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { getPathname } from "@/i18n/navigation";
import { useWebSession } from "@/modules/auth/hooks/use-web-session";
import { LanguageSwitch } from "./language-switch";
import { FitBrand } from "./fit-brand";

const PublicDestination = createContext<string | undefined>(undefined);

// nnkienn: các nút bắt đầu dùng cùng lối vào đã xác thực của trang công khai
export function PublicEntryLink({ locale, label }: { locale: Locale; label: string }) {
  const destination = useContext(PublicDestination);
  return <Link href={destination ? getPathname({ href: destination, locale }) : localizedPaths.register[locale]} className="button">
    {destination ? interfaceCopy(locale).t.entry.open : label}
  </Link>;
}

// nnkienn: nhận diện, ngôn ngữ và điều hướng nhất quán giữa các trang công khai
export function PublicShell({ children, locale, page = "home" }: {
  children: ReactNode; locale: Locale; page?: "home" | "guide";
}) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry;
  const home = localizedPaths.home[locale];
  const destination = useWebSession()?.entry?.destination;
  const accountHref = destination ? getPathname({ href: destination, locale }) : localizedPaths.login[locale];
  const headerNavigation = [
    { label: copy.nutritionNav, href: home + "#nutrition" },
    { label: copy.explore, href: home + "#features" },
    { label: copy.guide, href: localizedPaths.guide[locale] },
    { label: copy.faq, href: home + "#questions" },
  ];
  const navigation = [...headerNavigation, { label: copy.modes, href: home + "#display" }];
  return <div className="landing">
    <a className="skip-link" href="#landing-main">{copy.skip}</a>
    <header className="landing-header">
      <div className="landing-wrap landing-bar">
        <Link href={home} className="landing-brand" aria-label={t.brand + " · " + copy.home}>
          <FitBrand />
        </Link>
        <nav className="landing-nav" aria-label={copy.navigation}>
          {headerNavigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <div className="landing-actions">
          <LanguageSwitch paths={localizedPaths[page]} />
          {!destination && <Link href={accountHref} className="landing-login">{t.login}</Link>}
          <Link href={destination ? accountHref : localizedPaths.register[locale]} className="button landing-header-cta">
            {destination ? copy.open : copy.startPlan}<span aria-hidden="true">→</span>
          </Link>
        </div>
        <details className="landing-menu">
          <summary>
            <span className="landing-menu-label">{copy.menu}</span>
            <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </summary>
          <nav aria-label={copy.navigation}>
            {navigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
            {!destination && <Link href={accountHref}>{t.login}</Link>}
            <LanguageSwitch paths={localizedPaths[page]} />
          </nav>
        </details>
      </div>
    </header>
    <main id="landing-main" tabIndex={-1}>
      <PublicDestination.Provider value={destination}>{children}</PublicDestination.Provider>
    </main>
    <footer className="landing-footer">
      <div className="landing-wrap landing-footer-grid">
        <div className="landing-footer-brand">
          <Link href={home} className="landing-brand" aria-label={t.brand}>
            <FitBrand />
          </Link>
          <p>{copy.footerSummary}</p>
        </div>
        <nav aria-label={copy.footerExplore}>
          <h2>{copy.footerExplore}</h2>
          <ul>{navigation.map(({ label, href }) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
        </nav>
        <nav aria-label={copy.footerAccount}>
          <h2>{copy.footerAccount}</h2>
          <ul>
            <li><Link href={accountHref}>{destination ? copy.open : t.login}</Link></li>
            {!destination && <li><Link href={localizedPaths.register[locale]}>{t.register}</Link></li>}
          </ul>
        </nav>
        <nav aria-label={copy.footerAccess}>
          <h2>{copy.footerAccess}</h2>
          <ul>
            <li><Link href={localizedPaths.managed[locale]}>{t.security.managedLogin}</Link></li>
            <li><Link href={localizedPaths.forgot[locale]}>{t.security.forgotPassword}</Link></li>
            <li><Link href={getPathname({ href: "/delete-account", locale })}>{t.security.deleteAccount}</Link></li>
          </ul>
        </nav>
      </div>
      <div className="landing-wrap landing-footer-note">{t.medicalNote}</div>
    </footer>
  </div>;
}
