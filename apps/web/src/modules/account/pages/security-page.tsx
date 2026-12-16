"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, NavIcon, Notice, Shell } from "@/components/layout/shell";
import { TwoFactorSettings } from "../components/two-factor-settings";
import { AccountActivity, ChangeEmail } from "../components/account-activity";
import { OAuthButtons } from "@/modules/auth/components/oauth-buttons";
import { cachedFamilyAccess, checkFamilyAccess, clearFamilyAccessCache } from "../services/family-access";
import { SecurityDetail, SettingsLayout, SignOutButton } from "../components/settings-layout";

type Session = components["schemas"]["SessionDetails"];
type Activity = components["schemas"]["AuthEvent"];
type SecurityTopic = "sessions" | "password" | "email" | "twoFactor" | "activity" | "providers" | "setPassword" | "delete" | "logout";

// nnkienn: cho người dùng đổi mật khẩu và thu hồi phiên từ cùng màn bảo mật
export default function SecurityPage() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const [sessions, setSessions] = useState<Session[]>();
  const [activity, setActivity] = useState<Activity[]>([]);
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [factor, setFactor] = useState<components["schemas"]["TotpStatus"]>();
  const [entry, setEntry] = useState<components["schemas"]["SessionEntry"]>();
  const [simple, setSimple] = useState(false);
  const [family, setFamily] = useState(() => cachedFamilyAccess());
  const [topic, setTopic] = useState<SecurityTopic>();
  const [device, setDevice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const simpleHeading = useRef<HTMLHeadingElement>(null);

  // nnkienn: tải danh sách phiên chính chủ từ máy chủ
  async function loadSessions() {
    const [devices, events] = await Promise.all([
      browserApi.GET("/auth/sessions"), browserApi.GET("/auth/events"),
    ]);
    setSessions(apiData(devices));
    setActivity(apiData(events));
  }

  // nnkienn: giữ lối thiết lập 2FA riêng cho quản trị viên khi máy chủ yêu cầu
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const [session, signIn, devices, events] = await Promise.all([
        browserApi.GET("/auth/session", { signal }), browserApi.GET("/auth/methods", { signal }),
        browserApi.GET("/auth/sessions", { signal }), browserApi.GET("/auth/events", { signal }),
      ]);
      if (signal?.aborted) return;
      const current = apiData(session);
      if (current.destination === "/app") {
        const profile = apiData(await browserApi.GET("/profiles/me", { signal }));
        if (signal?.aborted) return;
        const isSimple = profile.ui_mode === "simple";
        setSimple(isSimple);
        if (!isSimple) {
          void checkFamilyAccess(profile.id, signal).then(allowed => {
            if (!signal?.aborted) setFamily(allowed);
          }).catch(() => undefined);
        } else {
          setFamily(false);
        }
      } else {
        setFamily(false);
      }
      setEntry(current);
      const methods = apiData(signIn);
      setMethods(methods);
      setSessions(apiData(devices));
      setActivity(apiData(events));
      if (methods.password) {
        const response = await browserApi.GET("/auth/2fa", { signal });
        if (!signal?.aborted) setFactor(apiData(response));
      }
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) {
        clearFamilyAccessCache();
        router.replace("/login");
      } else setError(errorText(failure, t.error));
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
    ["email", t.security.changeEmail],
    ["activity", t.security.events],
    ["providers", t.security.linkedProviders],
    ["setPassword", t.security.setPasswordThroughEmail],
    ["delete", t.security.deleteAccount],
    ["logout", t.logout],
  ] as const;
  const topics = choices.filter(([value]) =>
    value === "password" || value === "email" || value === "twoFactor" ? methods?.password
      : value === "setPassword" ? methods && !methods.managed && !methods.password
      : value === "providers" || value === "delete" ? methods && !methods.managed
      : true);

  const signInOptions = <>
    {methods?.password && <>
      {showsTopic("password") && <SecurityDetail simple={simple} icon="eye" title={t.security.changePassword}>
        <form method="post" onSubmit={changePassword} className="flow">
          <label>{t.security.oldPassword}<input name="oldPassword" type="password"
            autoComplete="current-password" maxLength={128} required /></label>
          <label>{t.security.newPassword}<input name="newPassword" type="password" aria-describedby="security-password-hint"
            autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <small className="muted" id="security-password-hint">{t.passwordHint}</small>
          <button className="button" disabled={busy} aria-busy={busy || undefined}>{t.security.changePassword}</button>
        </form>
      </SecurityDetail>}
      {factor ? <>
        {showsTopic("twoFactor") && <TwoFactorSettings simple={simple} status={factor} onChanged={load} />}
        {showsTopic("email") && <ChangeEmail simple={simple} requiresCode={factor.enabled} onChanged={loadSessions} />}
      </> : (showsTopic("twoFactor") || showsTopic("email")) && (error
        ? <button className="secondary" type="button" onClick={() => load()}>{t.retry}</button> : <Loading />)}
    </>}
    {methods && !methods.managed && <>
      {!methods.password && showsTopic("setPassword") && <Link className={simple ? "button" : "fit-setting-row"} href="/forgot-password">
        {simple ? t.security.setPasswordThroughEmail : <>
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="eye" /></span>
            <span className="fit-setting-copy"><strong>{t.security.setPasswordThroughEmail}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </>}
      </Link>}
      {showsTopic("providers") && <>
        {simple && methods.providers.length > 0 && <p>{methods.providers.map(provider => t.security[provider]).join(", ")}</p>}
        <OAuthButtons purpose="link" linked={methods.providers} locale={locale} asRows={!simple}
          canUnlink={Boolean(methods.password || methods.providers.length > 1)} onChanged={load} />
      </>}
    </>}
  </>;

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
        {simple ? signInOptions : (methods.password || !methods.managed) &&
          <section className="fit-setting-group" aria-labelledby="security-sign-in">
            <h2 id="security-sign-in">{t.login}</h2>
            <div className="fit-setting-list">{signInOptions}</div>
          </section>}
        {showsTopic("sessions") && <section className={simple ? "panel flow" : "fit-setting-group"} aria-labelledby={simple ? undefined : "security-devices"}>
          <h2 id={simple ? undefined : "security-devices"}>{t.security.sessions}</h2>
          {simple ? <ul className="fit-device-list">
            {sessions.map((session) => <li key={session.id}>
              <div><strong id={`security-device-${session.id}`}>{session.device_name ?? t.security.unknownDevice}</strong>
                <p className="muted">{session.last_seen_at
                  ? <>{t.security.lastSeen} <time dateTime={session.last_seen_at}>
                    {dateTime.format(new Date(session.last_seen_at))}
                  </time></> : t.security.noActivity}</p>
              </div>
              {session.current ? <span className="fit-device-current">{t.security.currentDevice}</span>
                : <label className="check">
                  <input type="radio" name="security-device" checked={device === session.id} disabled={busy}
                    aria-labelledby={`security-device-${session.id}`} onChange={() => setDevice(session.id)} />
                  {t.choose}
                </label>}
            </li>)}
          </ul> : <div className="fit-setting-list">
            {sessions.map(session => <div className="fit-setting-row fit-device-row" key={session.id}>
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="system" /></span>
                <span className="fit-setting-copy">
                  <strong id={`security-device-${session.id}`}>{session.device_name ?? t.security.unknownDevice}</strong>
                  <small>{session.last_seen_at
                    ? <>{t.security.lastSeen} · <time dateTime={session.last_seen_at}>{dateTime.format(new Date(session.last_seen_at))}</time></>
                    : t.security.noActivity}</small>
                  {session.ip_prefix && <small>{t.security.network.replace("{prefix}", session.ip_prefix)}</small>}
                </span>
              </span>
              {session.current ? <span className="fit-setting-status-pill" data-on>{t.security.currentDevice}</span>
                : <button type="button" className="secondary" disabled={busy} aria-haspopup="dialog"
                  aria-describedby={`security-device-${session.id}`} onClick={() => revoke(session)}>{t.security.revoke}</button>}
            </div>)}
            {activity.length > 0 && <AccountActivity simple={false} events={activity} />}
            {sessions.some(session => !session.current) && <button className="fit-setting-row fit-setting-danger" type="button" disabled={busy} aria-haspopup="dialog" onClick={() => revoke()}>
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" data-tone="danger" aria-hidden="true"><NavIcon name="close" /></span>
                <span className="fit-setting-copy"><strong>{t.security.revokeAll}</strong></span>
              </span>
            </button>}
          </div>}
          {simple && <div className="actions">
            {sessions.some(session => !session.current) &&
              <button className="button" disabled={busy || !selectedDevice} aria-haspopup="dialog"
                onClick={() => { if (selectedDevice) void revoke(selectedDevice); }}>{t.security.revoke}</button>}
            <button className="secondary" disabled={busy} aria-haspopup="dialog" onClick={() => revoke()}>{t.security.revokeAll}</button>
          </div>}
        </section>}
        {simple ? <>
          {topic === "activity" && <AccountActivity simple events={activity} />}
          {!methods.managed && topic === "delete" && <Link className="text-button" href="/delete-account">{t.security.deleteAccount}</Link>}
          {topic === "logout" && <SignOutButton />}
        </> : <section className="fit-setting-group" aria-labelledby="security-account">
          <h2 id="security-account">{t.settings.account}</h2>
          <div className="fit-setting-list">
            <SignOutButton asRow />
            {!methods.managed && <Link className="fit-setting-row fit-setting-danger" href="/delete-account">
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" data-tone="danger" aria-hidden="true"><NavIcon name="trash" /></span>
                <span className="fit-setting-copy"><strong>{t.security.deleteAccount}</strong></span>
              </span>
              <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
            </Link>}
          </div>
        </section>}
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

  return <Shell appChrome navigation={!entry || entry.destination === "/app" ? "settings" : undefined}>
    <SettingsLayout section="security" title={t.security.title} description={t.settings.securityHint}
      family={family} destination={entry?.destination}>
      {panels}
    </SettingsLayout>
    {confirmation}
  </Shell>;
}
