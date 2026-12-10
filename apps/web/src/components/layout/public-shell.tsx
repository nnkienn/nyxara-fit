"use client";

import Link from "next/link";
import { createContext, useContext, useRef, type ReactNode } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { getPathname } from "@/i18n/navigation";
import { useWebSession } from "@/modules/auth/hooks/use-web-session";
import { AppearanceControl } from "./appearance-control";
import { LanguageSwitch } from "./language-switch";
import { FitBrand } from "./fit-brand";
import { NavIcon } from "./nav-icon";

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
  const menu = useRef<HTMLDetailsElement>(null);
  const copy = t.entry;
  const home = localizedPaths.home[locale];
  const isLanding = page === "home";
  const destination = useWebSession()?.entry?.destination;
  const accountHref = destination ? getPathname({ href: destination, locale }) : localizedPaths.login[locale];
  const headerNavigation = [
    { label: copy.explore, href: home + "#features" },
    { label: copy.nutritionNav, href: home + "#nutrition" },
    { label: copy.guide, href: localizedPaths.guide[locale] },
    { label: isLanding ? copy.questions : copy.faq, href: home + "#questions" },
  ];
  const navigation = [...headerNavigation, { label: copy.modes, href: home + "#display" }];
  // nnkienn: đóng menu và trả focus về nút mở khi chọn mục hoặc nhấn Escape
  function closeMenu(restoreFocus = true) {
    if (!menu.current?.open) return;
    menu.current.open = false;
    if (restoreFocus) menu.current.querySelector("summary")?.focus({ preventScroll: true });
  }

  return <div className="landing" data-public-page={page} onKeyDown={event => {
    if (event.key !== "Escape" || !menu.current?.open) return;
    event.preventDefault();
    closeMenu();
  }}>
    <a className="skip-link" href="#landing-main">{copy.skip}</a>
    <header className="landing-header">
      <div className="landing-wrap landing-bar">
        <Link href={home} className="landing-brand" aria-label={t.brand}>
          <FitBrand app={isLanding} />
        </Link>
        <nav className="landing-nav" aria-label={copy.navigation}>
          {headerNavigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <div className="landing-actions" onFocus={() => closeMenu(false)} onPointerDown={() => closeMenu(false)}>
          <AppearanceControl compact />
          <LanguageSwitch paths={localizedPaths[page]} />
          <Link href={accountHref} className="landing-login" aria-label={destination ? copy.open : t.login}>
            <NavIcon name="account" /><span>{destination ? copy.open : t.login}</span>
          </Link>
        </div>
        <details className="landing-menu" ref={menu}>
          <summary>
            <span className="landing-menu-label">{copy.menu}</span>
            <NavIcon name="menu" />
          </summary>
          <nav aria-label={copy.navigation} onClick={event => {
            if (event.target instanceof Element && event.target.closest("a")) closeMenu();
          }}>
            {navigation.map(({ label, href }) => <Link key={href} href={href}>{label}</Link>)}
            <Link href={accountHref}>{destination ? copy.open : t.login}</Link>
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
            <FitBrand app={isLanding} />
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
