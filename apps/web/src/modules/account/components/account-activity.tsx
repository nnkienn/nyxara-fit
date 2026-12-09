"use client";

import { useFitCopy } from "@/i18n/copy";
import { useEffect, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";

type Event = components["schemas"]["AuthEvent"];

// nnkienn: cho chính chủ xác minh email mới và xem lịch sử đăng nhập đã rút gọn
export function AccountActivity({ onChanged, canChangeEmail }: {
  onChanged: () => Promise<void>;
  canChangeEmail: boolean;
}) {
  const { t, locale } = useFitCopy();
  const [events, setEvents] = useState<Event[]>([]);
  const [requiresCode, setRequiresCode] = useState<boolean>();
  const [challenge, setChallenge] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: dùng trạng thái 2FA và lịch sử từ máy chủ
  async function load() {
    const [activity, factor] = await Promise.all([
      browserApi.GET("/auth/events"), browserApi.GET("/auth/2fa"),
    ]);
    setEvents(apiData(activity));
    setRequiresCode(apiData(factor).enabled);
  }

  useEffect(() => { void load().catch((failure: unknown) => setError(errorText(failure, t.error))); }, []);

  // nnkienn: hiển thị phản hồi trung tính rồi xác nhận mã một lần
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      if (challenge) {
        apiData(await browserApi.POST("/auth/change-email/verify", { body: {
          registration_id: challenge, code: String(fields.get("verification")).trim(),
        } }));
        setChallenge(undefined);
        setMessage(t.security.changedEmail);
        await Promise.all([load(), onChanged()]);
      } else {
        const result = apiData(await browserApi.POST("/auth/change-email", { body: {
          email: String(fields.get("email")), password: String(fields.get("password")),
          code: requiresCode ? String(fields.get("code")).trim() : undefined,
        } }));
        setChallenge(result.registration_id);
        setMessage(result.message);
      }
      form.reset();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <>
    {canChangeEmail && <section className="panel flow">
      <h2>{t.security.changeEmail}</h2>
      {message && <Notice>{message}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {requiresCode !== undefined && <form method="post" className="flow" onSubmit={submit}>
        {challenge ? <label>{t.verificationCode}<input name="verification" inputMode="numeric"
          autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label> : <>
          <label>{t.security.newEmail}<input type="email" name="email" autoComplete="email" required /></label>
          <label>{t.security.oldPassword}<input type="password" name="password" autoComplete="current-password"
            maxLength={128} required /></label>
          {requiresCode && <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code"
            minLength={6} maxLength={16} required /></label>}
        </>}
        <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{challenge ? t.confirmCode : t.security.sendEmailCode}</button>
        {challenge && <button className="secondary" type="button" disabled={busy} onClick={() => {
          setChallenge(undefined); setMessage(""); setError("");
        }}>{t.security.cancel}</button>}
      </form>}
    </section>}
    <section className="panel flow">
      <h2>{t.security.events}</h2>
      <ul className="flow">{events.map((item) => <li key={item.id}>
        <strong>{t.security.eventNames[item.kind]}</strong>
        <p className="muted">{[new Date(item.created_at).toLocaleString(locale), item.device_name, item.ip_prefix]
          .filter(Boolean).join(", ")}</p>
      </li>)}</ul>
    </section>
  </>;
}
