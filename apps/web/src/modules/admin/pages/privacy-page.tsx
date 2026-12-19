"use client";

import { useEffect, useState } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { AdminAuditLog } from "@/modules/admin/components/admin-audit-log";
import { ConsentLookup } from "@/modules/admin/components/consent-lookup";
import { PrivacyQueue } from "@/modules/admin/components/privacy-queue";

type AdminSection = components["schemas"]["SessionEntry"]["admin_sections"][number];

// nnkienn: trang quản trị quyền riêng tư kiểm quyền qua admin_sections từ /auth/session
export default function PrivacyAdminPage() {
  const { t } = useFitCopy();
  const copy = t.admin.privacy;
  const router = useRouter();
  const [sections, setSections] = useState<AdminSection[] | null>(null);
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasPrivacy = Boolean(sections?.includes("privacy"));
  const hasContent = Boolean(sections?.includes("content"));

  // nnkienn: kiểm tra quyền privacy từ backend trước khi hiển thị 3 khối nghiệp vụ
  async function loadSession() {
    setError("");
    try {
      const entry = apiData(await browserApi.GET("/auth/session"));
      if (entry.destination === "/account/security") {
        router.replace(entry.destination);
        return;
      }
      setSections(entry.admin_sections);
      if (!entry.admin_sections.includes("privacy")) {
        setError(t.admin.forbidden);
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      else setError(errorText(failure, t.error));
    }
  }

  useEffect(() => { void loadSession(); }, []);

  // nnkienn: thu hồi phiên quản trị trước khi rời khu quản trị
  async function logout() {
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

  const refreshAudit = () => setAuditRefresh((value) => value + 1);

  return <Shell actions={sections && sections.length > 0 && <>
    {hasContent && <Link className="secondary" href="/admin">{t.admin.openContent}</Link>}
    <Link className="secondary" href="/account/security">{t.security.title}</Link>
    <button className="secondary" disabled={busy} onClick={logout}>{t.logout}</button>
  </>}>
    <div className="flow">
      <header className="flow admin-intro">
        <h1>{copy.title}</h1>
        <p>{copy.intro}</p>
      </header>
      {error && <Notice status="alert">{error}</Notice>}
      {sections === null && !error && <Loading />}
      {!hasPrivacy && error && <button className="secondary" onClick={loadSession}>{t.retry}</button>}
      {hasPrivacy && <>
        <PrivacyQueue onAuditChanged={refreshAudit} />
        <ConsentLookup onAuditChanged={refreshAudit} />
        <AdminAuditLog refreshKey={auditRefresh} />
      </>}
    </div>
  </Shell>;
}
