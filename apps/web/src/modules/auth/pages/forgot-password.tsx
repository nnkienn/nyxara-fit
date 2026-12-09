"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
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

  return <Shell actions={<LanguageSwitch paths={localizedPaths.forgot} />}>
    <section className="panel narrow flow">
      <h1>{t.security.forgotPassword}</h1>
      {message ? <Notice>{message}</Notice> : <form method="post" className="flow" onSubmit={submit}>
        <label>{t.email}<input type="email" name="email" autoComplete="email" required /></label>
        {error && <Notice status="alert">{error}</Notice>}
        <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{t.security.sendReset}</button>
      </form>}
      <Link href={localizedPaths.login[locale]}>{t.login}</Link>
    </section>
  </Shell>;
}
