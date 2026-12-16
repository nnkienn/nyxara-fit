"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { apiData } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { Notice, Shell } from "@/components/layout/shell";

// nnkienn: giữ mã phục hồi trong bộ nhớ và chỉ gửi nó trong nội dung POST
export default function ResetPassword() {
  const { t } = useFitCopy();
  const [token, setToken] = useState<string | null>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const { hash, pathname, search } = window.location;
    const captured = new URLSearchParams(hash.slice(1)).get("token");
    if (captured) window.history.replaceState(window.history.state, "", pathname + search);
    setToken((previous) => captured ?? previous ?? null);
  }, []);

  // nnkienn: xoá mã khỏi màn hình sau khi API đã đổi mật khẩu
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/reset-password", { body: { token, password } }));
      setToken(null);
      setDone(true);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-page">
    <Shell actions={<><AppearanceControl compact /><LanguageSwitch /></>}>
      <section className="auth-shell">
        <div className="auth-card">
          <div className="auth-heading">
            <h1>{t.security.resetPassword}</h1>
          </div>
          {done ? <Notice>{t.security.resetDone}</Notice> : token === undefined ? <Notice>{t.loading}</Notice>
            : token ? <form method="post" className="flow" onSubmit={submit}>
              <label>{t.security.newPassword}<input name="password" type="password"
                autoComplete="new-password" minLength={8} maxLength={128} required /></label>
              <small className="muted">{t.passwordHint}</small>
              {error && <Notice status="alert">{error}</Notice>}
              <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>
                {t.security.resetPassword}
              </button>
            </form> : <Notice status="alert">{t.security.invalidReset}</Notice>}
          <div className="auth-links">
            <Link className="text-button" href={done ? "/login" : "/forgot-password"}>
              {done ? t.login : t.security.forgotPassword}
            </Link>
          </div>
        </div>
      </section>
    </Shell>
  </div>;
}
