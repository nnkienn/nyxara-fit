"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";
import { TwoFactorSettings } from "../components/two-factor-settings";
import { AccountActivity } from "../components/account-activity";
import { OAuthButtons } from "@/modules/auth/components/oauth-buttons";
import { SettingsLayout, SignOutButton } from "../components/settings-layout";

type Session = components["schemas"]["SessionDetails"];

// nnkienn: cho người dùng đổi mật khẩu và thu hồi phiên từ cùng màn bảo mật
export default function SecurityPage() {
  const { t, locale } = useFitCopy();
  const router = useRouter();
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const [sessions, setSessions] = useState<Session[]>();
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [entry, setEntry] = useState<components["schemas"]["SessionEntry"]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // nnkienn: tải danh sách phiên chính chủ từ máy chủ
  async function loadSessions() {
    setSessions(apiData(await browserApi.GET("/auth/sessions")));
  }

  // nnkienn: giữ lối thiết lập 2FA riêng cho quản trị viên khi máy chủ yêu cầu
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const [session, signIn, devices] = await Promise.all([
        browserApi.GET("/auth/session", { signal }), browserApi.GET("/auth/methods", { signal }),
        browserApi.GET("/auth/sessions", { signal }),
      ]);
      if (signal?.aborted) return;
      setEntry(apiData(session));
      setMethods(apiData(signIn));
      setSessions(apiData(devices));
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      else setError(errorText(failure, t.error));
    }
  }, [router, t.error]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: xác nhận đăng xuất từ xa và tải lại trạng thái sau khi máy chủ thu hồi
  async function revoke(session?: Session) {
    if (!window.confirm(session ? t.security.confirmRevoke : t.security.confirmRevokeAll)) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      if (session) {
        apiData(await browserApi.DELETE("/auth/sessions/{session_id}", {
          params: { path: { session_id: session.id } },
        }));
        await loadSessions();
        setMessage(t.security.revoked);
      } else {
        apiData(await browserApi.DELETE("/auth/sessions"));
        router.replace("/");
      }
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: làm mới danh sách sau khi đổi mật khẩu thu hồi các phiên khác
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setMessage("");
    setError("");
    try {
      apiData(await browserApi.POST("/auth/change-password", { body: {
        old_password: String(fields.get("oldPassword")),
        new_password: String(fields.get("newPassword")),
      } }));
      form.reset();
      await loadSessions();
      setMessage(t.security.changedPassword);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <Shell appChrome navigation={entry?.destination === "/app" ? "settings" : undefined}>
    <SettingsLayout section="security" title={t.security.title} description={t.settings.securityHint}
      destination={entry?.destination ?? "/account/security"}>
      {error && <Notice status="alert">{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {!sessions || !methods ? error ? <button className="secondary" onClick={() => load()}>{t.retry}</button> : <Notice>{t.loading}</Notice> : <>
        <section className="panel flow">
          <h2>{t.security.sessions}</h2>
          <ul className="fit-device-list">
            {sessions.map((session) => <li key={session.id}>
              <div><strong>{session.device_name ?? t.security.unknownDevice}</strong>
              <p className="muted">{session.last_seen_at
                ? <>{t.security.lastSeen} · <time dateTime={session.last_seen_at}>
                  {dateTime.format(new Date(session.last_seen_at))}
                </time></> : t.security.noActivity}</p></div>
              {session.current ? <span className="fit-device-current">{t.security.currentDevice}</span> :
                <button className="secondary" disabled={busy} onClick={() => revoke(session)}>
                  {t.security.revoke}
                </button>}
            </li>)}
          </ul>
          <button className="secondary" disabled={busy} onClick={() => revoke()}>
            {t.security.revokeAll}
          </button>
        </section>
        {methods.password && <section className="panel flow">
          <h2>{t.security.changePassword}</h2>
          <form method="post" onSubmit={changePassword} className="flow">
            <label>{t.security.oldPassword}<input name="oldPassword" type="password"
              autoComplete="current-password" maxLength={128} required /></label>
            <label>{t.security.newPassword}<input name="newPassword" type="password"
              autoComplete="new-password" minLength={8} maxLength={128} required /></label>
            <small>{t.passwordHint}</small>
            <button className="button" disabled={busy}>{busy ? t.loading : t.security.changePassword}</button>
          </form>
        </section>}
        {methods.password && <TwoFactorSettings onChanged={() => load()} />}
        <AccountActivity onChanged={loadSessions} canChangeEmail={methods.password} />
        {!methods.managed && <>
          <section className="panel flow">
            <h2>{t.security.linkedProviders}</h2>
            {methods.providers.length > 0 && <p>{methods.providers.map((provider) => t.security[provider]).join(" · ")}</p>}
            <OAuthButtons purpose="link" linked={methods.providers} />
            {!methods.password && <Link href="/forgot-password">{t.security.setPasswordThroughEmail}</Link>}
          </section>
          <section className="panel flow"><Link className="text-button" href="/delete-account">{t.security.deleteAccount}</Link></section>
        </>}
        <SignOutButton />
      </>}
    </SettingsLayout>
  </Shell>;
}
