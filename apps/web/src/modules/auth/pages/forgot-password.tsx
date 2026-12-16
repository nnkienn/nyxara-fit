"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";

// nnkienn: gửi yêu cầu phục hồi với cùng phản hồi cho mọi địa chỉ
export default function ForgotPassword({ locale = "vi" }: { locale?: Locale }) {
  const { t } = interfaceCopy(locale);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // nnkienn: hiển thị phản hồi chung từ API sau khi gửi yêu cầu
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    setBusy(true);
    setError("");
    try {
      const result = apiData(await browserApi.POST("/auth/forgot-password", { body: { email } }));
      setMessage(locale === "en" ? t.security.resetRequested : result.message);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-page">
    <Shell actions={<><AppearanceControl compact /><LanguageSwitch paths={localizedPaths.forgot} /></>}>
      <section className="auth-shell">
        <div className="auth-card">
          <div className="auth-heading">
            <h1>{t.security.forgotPassword}</h1>
          </div>
          {message ? <Notice>{message}</Notice> : <form method="post" className="flow" onSubmit={submit}>
            <label>{t.email}<input type="email" name="email" autoComplete="email" required /></label>
            {error && <Notice status="alert">{error}</Notice>}
            <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>
              {t.security.sendReset}
            </button>
          </form>}
          <div className="auth-links">
            <Link className="text-button" href={localizedPaths.login[locale]}>{t.login}</Link>
          </div>
        </div>
      </section>
    </Shell>
  </div>;
}
