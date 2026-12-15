"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useState } from "react";
import { apiData, type components, type FitIconName } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import "@/modules/settings/settings.css";

// nnkienn: điều hướng cài đặt và đường quay lại trên điện thoại
export function SettingsLayout({ section, children, family = false, title, description, onBack, destination = "/app" }: {
  section: "overview" | "security" | "family" | "detail" | "withdraw";
  onBack?: () => void;
  children: ReactNode;
  family?: boolean;
  title?: string;
  description?: string;
  destination?: components["schemas"]["SessionEntry"]["destination"] | undefined;
}) {
  const { t, easy } = useFitCopy();
  const detail = section === "detail" || section === "withdraw";
  const back = destination === "/admin" ? "/admin" : section === "overview" ? "/app"
    : section === "withdraw" ? "/account?edit=data" : "/account";
  const links = [
    { key: "overview", href: "/account", label: easy.settings, icon: "account" as const },
    { key: "security", href: "/account/security", label: t.security.title, icon: "eye" as const },
    ...(family ? [{ key: "family", href: "/account/family", label: t.security.family, icon: "qr" as const }] : []),
  ];
  return <div className="fit-settings">
    {destination !== "/account/security" && <aside className="fit-settings-sidebar">
      <Link className="fit-settings-back" href={back} onNavigate={onBack} replace={detail}>
        <NavIcon name="back" />{destination === "/admin" ? t.admin.title : section === "overview" ? t.dashboard.today : section === "withdraw" ? t.myData.title : easy.settings}
      </Link>
      {(destination === "/app" || destination === undefined) && <nav aria-label={easy.settings}>
        {links.map(({ key, href, label, icon }) => <Link key={key} href={href}
          aria-current={key === section ? "page" : key === "overview" && detail ? "location" : undefined}>
          <NavIcon name={icon} /><span>{label}</span>
        </Link>)}
      </nav>}
    </aside>}
    <div className="fit-settings-main">
      {title && <header className="fit-settings-heading">
        <h1 tabIndex={-1}>{title}</h1>
        {description && <p>{description}</p>}
      </header>}
      {children}
    </div>
  </div>;
}

// nnkienn: hàng thao tác có nhãn, giá trị hiện tại và trạng thái mở
export function SettingAction({ icon, label, detail, danger, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: FitIconName; label: string; detail?: string; danger?: boolean;
}) {
  return <button type="button" className={danger ? "fit-setting-row fit-setting-danger" : "fit-setting-row"} {...props}>
    <span className="fit-setting-lead">
      <span className="fit-setting-icon" data-tone={danger ? "danger" : undefined} aria-hidden="true"><NavIcon name={icon} /></span>
      <span className="fit-setting-copy"><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
    </span>
    {detail && <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="edit" /></span>}
    {props["aria-expanded"] !== undefined && <span className="fit-setting-chevron" aria-hidden="true">
      <NavIcon name="chevronDown" />
    </span>}
  </button>;
}

// nnkienn: mở từng thao tác bảo mật trong danh sách cài đặt, giữ màn riêng ở chế độ Đơn giản
export function SecurityDetail({ title, icon, simple, status, open, children }: {
  title: string;
  icon: FitIconName;
  simple: boolean;
  status?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  if (simple) return <section className="panel flow">{children}</section>;
  return <details className="fit-security-detail" open={open}>
    <summary className="fit-setting-row">
      <span className="fit-setting-lead">
        <span className="fit-setting-icon" data-tone={icon === "qr" || icon === "history" ? "water" : undefined} aria-hidden="true">
          <NavIcon name={icon} />
        </span>
        <span className="fit-setting-copy"><strong>{title}</strong></span>
      </span>
      {status}
      <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="chevronDown" /></span>
    </summary>
    <div className="fit-setting-block">{children}</div>
  </details>;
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

  return <>
    <button className={asRow ? "fit-setting-row fit-setting-danger" : "secondary"} type="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined} aria-haspopup="dialog" onClick={signOut}>
      {asRow ? <span className="fit-setting-lead">
        <span className="fit-setting-icon" data-tone="danger" aria-hidden="true"><NavIcon name="close" /></span>
        <span className="fit-setting-copy"><strong>{t.logout}</strong><small>{t.settings.logoutHint}</small></span>
      </span> : t.logout}
    </button>
    {error && <Notice status="alert">{error}</Notice>}
    {confirmation}
  </>;
}
