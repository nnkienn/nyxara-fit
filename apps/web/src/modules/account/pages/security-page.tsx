"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice, Shell } from "@/components/layout/shell";
import { TwoFactorSettings } from "../components/two-factor-settings";
import { AccountActivity } from "../components/account-activity";
import { OAuthButtons } from "@/modules/auth/components/oauth-buttons";
import { SettingsLayout, SignOutButton } from "../components/settings-layout";

type Session = components["schemas"]["SessionDetails"];
type SecurityTopic = "sessions" | "password" | "twoFactor" | "activity" | "providers" | "setPassword" | "delete" | "logout";

// nnkienn: cho người dùng đổi mật khẩu và thu hồi phiên từ cùng màn bảo mật
export default function SecurityPage() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const [sessions, setSessions] = useState<Session[]>();
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [entry, setEntry] = useState<components["schemas"]["SessionEntry"]>();
  const [simple, setSimple] = useState(false);
  const [topic, setTopic] = useState<SecurityTopic>();
  const [device, setDevice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const simpleHeading = useRef<HTMLHeadingElement>(null);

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
      const current = apiData(session);
      if (current.destination === "/app") {
        const profile = apiData(await browserApi.GET("/profiles/me", { signal }));
        if (signal?.aborted) return;
        setSimple(profile.ui_mode === "simple");
      }
      setEntry(current);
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

  useEffect(() => { if (simple) simpleHeading.current?.focus(); }, [simple, topic]);

  // nnkienn: xác nhận đăng xuất từ xa và tải lại trạng thái sau khi máy chủ thu hồi
  async function revoke(session?: Session) {
    if (!await requestConfirmation(session ? t.security.confirmRevoke : t.security.confirmRevokeAll,
      session ? t.security.revoke : t.security.revokeAll)) return;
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
    if (simple && !await requestConfirmation(t.security.confirmChangePassword, t.security.changePassword)) return;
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

  const selectedDevice = sessions?.find(session => !session.current && session.id === device);
  // nnkienn: mỗi bước Đơn giản mở một nhóm thao tác bảo mật
  const showsTopic = (value: SecurityTopic) => !simple || topic === value;
  const choices = [
    ["sessions", t.security.sessions],
    ["password", t.security.changePassword],
    ["twoFactor", t.security.twoFactor],
    ["activity", t.security.events],
    ["providers", t.security.linkedProviders],
    ["setPassword", t.security.setPasswordThroughEmail],
    ["delete", t.security.deleteAccount],
    ["logout", t.logout],
  ] as const;
  const topics = choices.filter(([value]) =>
    value === "password" || value === "twoFactor" ? methods?.password
      : value === "setPassword" ? methods && !methods.managed && !methods.password
      : value === "providers" || value === "delete" ? methods && !methods.managed
      : true);

  const panels = <>
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {!sessions || !methods
      ? error ? <button className="secondary" onClick={() => load()}>{t.retry}</button> : <Loading />
      : simple && !topic ? <form className="panel flow" onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("security-topic");
        setTopic(topics.find(([key]) => key === value)?.[0]);
        setMessage("");
        setError("");
      }}>
        <fieldset className="flow">
          <legend>{t.choose}</legend>
          {topics.map(([value, label]) => <label className="check" key={value}>
            <input type="radio" name="security-topic" value={value} required />{label}
          </label>)}
        </fieldset>
        <button className="button">{t.coach.continue}</button>
      </form> : <>
        {showsTopic("sessions") && <section className="panel flow">
          <h2>{t.security.sessions}</h2>
          <ul className="fit-device-list">
            {sessions.map((session) => <li key={session.id}>
              <div><strong id={simple ? `security-device-${session.id}` : undefined}>{session.device_name ?? t.security.unknownDevice}</strong>
                <p className="muted">{session.last_seen_at
                  ? <>{t.security.lastSeen} <time dateTime={session.last_seen_at}>
                    {dateTime.format(new Date(session.last_seen_at))}
                  </time></> : t.security.noActivity}</p>
              </div>
              {session.current ? <span className="fit-device-current">{t.security.currentDevice}</span>
                : simple ? <label className="check">
                  <input type="radio" name="security-device" checked={device === session.id} disabled={busy}
                    aria-labelledby={`security-device-${session.id}`} onChange={() => setDevice(session.id)} />
                  {t.choose}
                </label> : <button className="secondary" disabled={busy} aria-haspopup="dialog" onClick={() => revoke(session)}>
                  {t.security.revoke}
                </button>}
            </li>)}
          </ul>
          <div className="actions">
            {simple && sessions.some(session => !session.current) &&
              <button className="button" disabled={busy || !selectedDevice} aria-haspopup="dialog"
                onClick={() => { if (selectedDevice) void revoke(selectedDevice); }}>{t.security.revoke}</button>}
            <button className="secondary" disabled={busy} aria-haspopup="dialog" onClick={() => revoke()}>{t.security.revokeAll}</button>
          </div>
        </section>}
        {methods.password && showsTopic("password") && <section className="panel flow">
          <h2>{t.security.changePassword}</h2>
          <form method="post" onSubmit={changePassword} className="flow">
            <label>{t.security.oldPassword}<input name="oldPassword" type="password"
              autoComplete="current-password" maxLength={128} required /></label>
            <label>{t.security.newPassword}<input name="newPassword" type="password"
              autoComplete="new-password" minLength={8} maxLength={128} required /></label>
            <small>{t.passwordHint}</small>
            <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{t.security.changePassword}</button>
          </form>
        </section>}
        {methods.password && showsTopic("twoFactor") && <TwoFactorSettings onChanged={() => load()} />}
        {showsTopic("activity") && <AccountActivity onChanged={loadSessions} canChangeEmail={methods.password} />}
        {!methods.managed && <>
          {showsTopic("providers") && <section className="panel flow">
            <h2>{t.security.linkedProviders}</h2>
            {methods.providers.length > 0 && <p>{methods.providers.map((provider) => t.security[provider]).join(", ")}</p>}
            <OAuthButtons purpose="link" linked={methods.providers} />
            {!simple && !methods.password && <Link href="/forgot-password">{t.security.setPasswordThroughEmail}</Link>}
          </section>}
          {simple && topic === "setPassword" && <Link className="button" href="/forgot-password">{t.security.setPasswordThroughEmail}</Link>}
          {showsTopic("delete") && <section className="panel flow"><Link className="text-button" href="/delete-account">{t.security.deleteAccount}</Link></section>}
        </>}
        {showsTopic("logout") && <SignOutButton />}
      </>}
  </>;

  if (simple) return <Shell simple appChrome actions={topic
    ? <button className="secondary" type="button" disabled={busy} onClick={() => setTopic(undefined)}>{easy.back}</button>
    : <Link className="secondary" href="/account">{easy.back}</Link>}>
    <div className="narrow flow">
      <h1 ref={simpleHeading} tabIndex={-1}>{choices.find(([value]) => value === topic)?.[1] ?? t.security.title}</h1>
      {panels}
      {confirmation}
    </div>
  </Shell>;

  return <Shell appChrome navigation={entry?.destination === "/app" ? "settings" : undefined}>
    <SettingsLayout section="security" title={t.security.title} description={t.settings.securityHint}
      destination={entry?.destination ?? "/account/security"}>
      {panels}
    </SettingsLayout>
    {confirmation}
  </Shell>;
}
