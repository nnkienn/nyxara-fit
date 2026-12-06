import { Link } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { LanguageSwitch } from "./language-switch";
import type { ReactNode } from "react";

// nnkienn: khung trang điều hướng nhẹ cho máy tính và điện thoại
export function Shell({ children, actions, simple = false, appChrome = false, navigation }: {
  children: ReactNode; actions?: ReactNode; simple?: boolean; appChrome?: boolean;
  navigation?: "today" | "workout" | "journal" | "settings";
}) {
  const { t, easy } = useFitCopy();
  const tabs = [
    { key: "today", label: t.dashboard.today, href: "/app" },
    { key: "workout", label: t.dashboard.training, href: "/app/workout" },
    { key: "journal", label: t.journal.title, href: "/app/journal" },
    { key: "settings", label: easy.settings, href: "/account" },
  ] as const;
  const hasNavigation = navigation && !simple;
  return (
    <div className={[simple && "simple-mode", appChrome && "app-shell", hasNavigation && "app-shell-nav"].filter(Boolean).join(" ")}>
      {appChrome && <a className="app-skip" href="#app-main">{t.dashboard.skip}</a>}
      <header className="top">
        <div className="bar">
          <Link href={appChrome ? "/app" : "/"} className="brand">
            {/* nnkienn: biểu tượng nhẹ dùng chung với PWA */}
            <img src="/icon-192.png" width="36" height="36" alt="" />
            {t.brand}
          </Link>
          {hasNavigation && <nav className="fit-app-nav" aria-label={t.entry.navigation}>
            {tabs.map(({ key, label, href }) => <Link key={key} href={href} aria-current={key === navigation ? "page" : undefined}>{label}</Link>)}
          </nav>}
          {(actions || (appChrome && !simple && !hasNavigation)) && <div className="actions">
            {actions}{appChrome && !simple && !hasNavigation && <LanguageSwitch />}
          </div>}
        </div>
      </header>
      <main className="content" id={appChrome ? "app-main" : undefined} tabIndex={appChrome ? -1 : undefined}>{children}</main>
      <footer className="footer">{t.medicalNote}</footer>
    </div>
  );
}

// nnkienn: thông báo trạng thái có thể đọc bằng trình đọc màn hình
export function Notice({ children, status = "status" }: { children: ReactNode; status?: "status" | "alert" }) {
  return <p className={status === "alert" ? "notice alert" : "notice"} role={status}>{children}</p>;
}
