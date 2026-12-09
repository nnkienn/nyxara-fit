"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";

// nnkienn: điều hướng cài đặt và đường quay lại trên điện thoại
export function SettingsLayout({ section, children, family = false, title, description, destination = "/app" }: {
  section: "overview" | "security" | "family";
  children: ReactNode;
  family?: boolean;
  title: string;
  description?: string;
  destination?: components["schemas"]["SessionEntry"]["destination"];
}) {
  const { t, easy } = useFitCopy();
  const links = [
    { key: "overview", href: "/account", label: easy.settings },
    { key: "security", href: "/account/security", label: t.security.title },
    ...(family ? [{ key: "family", href: "/account/family", label: t.security.family }] : []),
  ];
  return <div className="fit-settings">
    {destination !== "/account/security" && <aside className="fit-settings-sidebar">
      <Link className="fit-settings-back" href={destination === "/admin" ? destination : section === "overview" ? "/app" : "/account"}>
        <NavIcon name="back" />{destination === "/admin" ? t.admin.title : section === "overview" ? t.dashboard.today : easy.settings}
      </Link>
      {destination === "/app" && <nav aria-label={easy.settings}>
        {links.map(({ key, href, label }) => <Link key={key} href={href}
          aria-current={key === section ? "page" : undefined}>{label}</Link>)}
      </nav>}
    </aside>}
    <div className="fit-settings-main">
      <header className="fit-settings-heading">
        <h1 tabIndex={-1}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {children}
    </div>
  </div>;
}

// nnkienn: dùng cùng thao tác đăng xuất trên tổng quan và trang bảo mật
export function SignOutButton({ asRow = false }: { asRow?: boolean }) {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t } = useFitCopy();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: xác nhận rồi thu hồi đúng phiên đang sử dụng
  async function signOut() {
    if (!await requestConfirmation(t.settings.confirmLogout, t.logout)) return;
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/logout"));
      router.replace("/");
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  return <div>
    <button className={asRow ? "fit-setting-row fit-setting-danger" : "secondary"} type="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined} aria-haspopup="dialog" onClick={signOut}>
      {asRow ? <span><strong>{t.logout}</strong><small>{t.settings.logoutHint}</small></span> : t.logout}
    </button>
    {error && <Notice status="alert">{error}</Notice>}
    {confirmation}
  </div>;
}
