"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserSets } from "@/modules/workout/browser-sets";
import { clearLocalWorkout } from "@/modules/workout/set-queue";
import { localizedPaths } from "@/app/localized-paths";
import { browserApi, errorText } from "@/client/api";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { Notice, Shell } from "@/components/layout/shell";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { OAuthButtons } from "@/modules/auth/components/oauth-buttons";

// nnkienn: người dùng có thể tự xóa tài khoản trên web kể cả khi đã gỡ ứng dụng
export default function DeleteAccount() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const [stage, setStage] = useState<"checking" | "login" | "confirm" | "done">("checking");
  const [busy, setBusy] = useState(false);
  const [requiresCode, setRequiresCode] = useState(false);
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [error, setError] = useState("");

  // nnkienn: chỉ hiện form xóa sau khi API xác nhận phiên chính chủ
  async function load() {
    setError("");
    try {
      const [factor, credentials] = await Promise.all([
        browserApi.GET("/auth/2fa"), browserApi.GET("/auth/methods"),
      ]);
      setRequiresCode(apiData(factor).enabled);
      setMethods(apiData(credentials));
      setStage("confirm");
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) setStage("login");
      else setError(errorText(failure, t.error));
    }
  }

  useEffect(() => { void load(); }, []);

  // nnkienn: xác nhận ý định và xác thực lại trước khi API xóa dữ liệu
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password"));
    const code = requiresCode ? String(fields.get("code")).trim() : undefined;
    if (!await requestConfirmation(t.security.deleteConfirm, t.security.deleteAccount, true)) return;
    setBusy(true);
    setError("");
    try {
      const profile = apiData(await browserApi.GET("/profiles/me"));
      apiData(await browserApi.POST("/auth/delete-account", { body: { password, code } }));
      clearLocalWorkout(browserSets, profile.id);
      setStage("done");
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) setStage("login");
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  const signedIn = stage === "confirm";
  return <div className={signedIn ? undefined : "auth-page"}>
    <Shell appChrome={signedIn} navigation={signedIn ? "settings" : undefined}
      actions={signedIn ? undefined : <><AppearanceControl compact /><LanguageSwitch paths={localizedPaths.deleteAccount} /></>}>
      <div className="narrow flow">
        <section className="auth-shell">
          <div className="auth-card">
            <div className="auth-heading">
              <h1>{t.security.deleteTitle}</h1>
              <p className="muted">{t.security.deleteDetails}</p>
            </div>
            {error && <Notice status="alert">{error}</Notice>}
            {stage === "done" ? <Notice>{t.security.deleteDone}</Notice> : <>
              <p className="muted">{t.security.deleteRetention}</p>
              {stage === "checking" && (error
                ? <button type="button" className="secondary" onClick={load}>{t.retry}</button>
                : <Notice>{t.loading}</Notice>)}
              {stage === "login" && <p>{t.security.deleteSignIn}</p>}
              {stage === "confirm" && methods?.managed && <Notice>{t.security.managedByFamily}</Notice>}
              {stage === "confirm" && methods?.password && <form method="post" className="flow" onSubmit={submit}>
                <label>{t.security.oldPassword}<input name="password" type="password"
                  autoComplete="current-password" maxLength={128} required /></label>
                {requiresCode && <label>{t.security.twoFactorCode}<input name="code"
                  autoComplete="one-time-code" autoCapitalize="none" minLength={6} maxLength={16} required />
                </label>}
                <button className="danger-button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>
                  {t.security.deleteAccount}
                </button>
              </form>}
              {stage === "confirm" && methods && methods.providers.length > 0 && <>
                <p>{t.security.providerReauth}</p>
                <OAuthButtons purpose="delete" linked={methods.providers} locale={locale} />
              </>}
            </>}
            <div className="auth-links">
              <Link className="text-button" href={signedIn ? "/account/security" : "/"}>
                {signedIn ? t.security.title : t.back}
              </Link>
            </div>
          </div>
        </section>
        {stage === "login" && <AuthPanel signedIn={load} allowRegistration={false} locale={locale} />}
      </div>
      {confirmation}
    </Shell>
  </div>;
}
