"use client";

import Image from "next/image";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { getPathname } from "@/i18n/navigation";
import { useWebSession } from "@/modules/auth/hooks/use-web-session";
import { LanguageSwitch } from "./language-switch";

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
  const accountLabel = destination ? copy.open : t.login;
  const navigation = [
    { label: copy.nutritionNav, href: home + "#nutrition" },
    { label: copy.explore, href: home + "#features" },
    { label: copy.modes, href: home + "#display" },
    { label: copy.guide, href: localizedPaths.guide[locale] },
    { label: copy.faq, href: home + "#questions" },
  ];
  return <div className="landing">
    <a className="skip-link" href="#landing-main">{copy.skip}</a>
    <header className="landing-header">
      <div className="landing-wrap landing-bar">
        <Link href={home} className="landing-brand" aria-label={t.brand + " · " + copy.home}>
          <Image unoptimized src="/icon-192.png" width={36} height={36} alt="" />{t.brand}
        </Link>
        <nav className="landing-nav" aria-label={copy.navigation}>
          {navigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <div className="landing-actions">
          <LanguageSwitch paths={localizedPaths[page]} />
          <Link href={accountHref} className="landing-login">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="7.5" r="3.5" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" />
            </svg>
            <span>{accountLabel}</span>
          </Link>
          {!destination && <Link href={localizedPaths.register[locale]} className="landing-header-cta">{t.register}</Link>}
        </div>
        <details className="landing-menu">
          <summary>
            <span className="landing-menu-label">{copy.menu}</span>
            <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </summary>
          <nav aria-label={copy.navigation}>
            {navigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
            {destination ? <Link href={accountHref}>{accountLabel}</Link>
              : <Link href={localizedPaths.register[locale]}>{t.register}</Link>}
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
          <Link href={home} className="landing-brand">
            <Image unoptimized src="/icon-192.png" width={34} height={34} alt="" />{t.brand}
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
            <li><Link href={accountHref}>{accountLabel}</Link></li>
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
