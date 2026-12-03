"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";

// nnkienn: đăng nhập hồ sơ trên web bằng mã do người quản lý tạo
export default function ManagedLogin({ locale = "vi" }: { locale?: Locale }) {
  const { t } = interfaceCopy(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
    if (!code) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (/^[A-Za-z0-9_-]{43}$/.test(code)) setToken(code);
    else setError(t.security.scanInvalid);
  }, [t.security.scanInvalid]);

  // nnkienn: gửi mã một lần và về hồ sơ sau khi máy chủ cấp cookie
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = token ?? String(new FormData(event.currentTarget).get("code")).trim();
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/managed-login", { body: { code } }));
      window.location.replace("/app");
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <Shell locale={locale} actions={<LanguageSwitch locale={locale} paths={localizedPaths.managed} />}><section className="panel narrow flow simple-mode">
    <h1>{t.security.managedLogin}</h1>
    <form method="post" className="flow" onSubmit={submit}>
      {token ? <p>{t.security.useQr}</p> : <label>{t.security.managedCode}<input name="code" inputMode="numeric"
        autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : t.login}</button>
    </form>
    {token ? <button className="secondary" disabled={busy} onClick={() => { setToken(undefined); setError(""); }}>
      {t.security.managedCode}
    </button> : <Link className="secondary" href={localizedPaths.login[locale]}>{t.back}</Link>}
  </section></Shell>;
}
