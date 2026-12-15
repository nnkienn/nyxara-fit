"use client";

import { useFitCopy } from "@/i18n/copy";
import { useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { SecurityDetail } from "./settings-layout";

// nnkienn: dùng trạng thái xác thực hai bước của trang để yêu cầu mã khi đổi email
export function ChangeEmail({ onChanged, requiresCode, simple }: {
  onChanged: () => Promise<void>;
  requiresCode: boolean;
  simple: boolean;
}) {
  const { t } = useFitCopy();
  const [challenge, setChallenge] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
        await onChanged();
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

  return <SecurityDetail simple={simple} icon="edit" title={t.security.changeEmail}>
      {message && <Notice>{message}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <form method="post" className="flow" onSubmit={submit}>
        {challenge ? <label>{t.verificationCode}<input name="verification" inputMode="numeric"
          autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label> : <>
          <label>{t.security.newEmail}<input type="email" name="email" autoComplete="email" required /></label>
          <label>{t.security.oldPassword}<input type="password" name="password" autoComplete="current-password"
            maxLength={128} required /></label>
          {requiresCode && <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code"
            minLength={6} maxLength={16} required /></label>}
        </>}
        <div className="actions">
          <button className="button" disabled={busy} aria-busy={busy || undefined}>
            {challenge ? t.confirmCode : t.security.sendEmailCode}
          </button>
          {challenge && <button className="secondary" type="button" disabled={busy} onClick={() => {
            setChallenge(undefined); setMessage(""); setError("");
          }}>{t.security.cancel}</button>}
        </div>
      </form>
  </SecurityDetail>;
}

// nnkienn: hiện nhật ký theo đúng thứ tự và thiết bị ghi trên từng sự kiện
export function AccountActivity({ events, simple }: {
  events: components["schemas"]["AuthEvent"][];
  simple: boolean;
}) {
  const { t, locale } = useFitCopy();
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return <SecurityDetail simple={simple} icon="history" title={t.security.events}>
    <ul className={simple ? "flow" : "fit-device-log"}>{events.map(item => <li key={item.id}>
      <div>
        <strong>{t.security.eventNames[item.kind]}</strong>
        <p className="muted">{[item.device_name, item.ip_prefix].filter(Boolean).join(" · ")}</p>
      </div>
      <time dateTime={item.created_at}>{dateTime.format(new Date(item.created_at))}</time>
    </li>)}</ul>
  </SecurityDetail>;
}
