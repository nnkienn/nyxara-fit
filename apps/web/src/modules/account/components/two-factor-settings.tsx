"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { SecurityDetail } from "./settings-layout";

// nnkienn: thiết lập TOTP và hiển thị mã dự phòng chỉ trong lần vừa xác nhận
export function TwoFactorSettings({ status, onChanged, simple }: {
  status: components["schemas"]["TotpStatus"];
  onChanged: () => Promise<void>;
  simple: boolean;
}) {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t } = useFitCopy();
  const [secret, setSecret] = useState<string>();
  const [recovery, setRecovery] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: gửi đúng bằng chứng khi bắt đầu, bật hoặc tắt xác thực hai bước
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("password") ?? "");
    const code = String(fields.get("code") ?? "").trim();
    if (status.enabled && !await requestConfirmation(t.security.twoFactorDisableConfirm, t.security.twoFactorDisable, true)) return;
    setBusy(true);
    setError("");
    try {
      if (status.enabled) {
        apiData(await browserApi.POST("/auth/2fa/disable", { body: { password, code } }));
        setRecovery(undefined);
        await onChanged();
      } else if (secret) {
        const result = apiData(await browserApi.POST("/auth/2fa/enable", { body: { code } }));
        setSecret(undefined);
        setRecovery(result.recovery_codes);
        await onChanged();
      } else {
        const result = apiData(await browserApi.POST("/auth/2fa/setup", { body: { password } }));
        setSecret(result.secret);
      }
      form.reset();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <SecurityDetail simple={simple} icon="qr" title={t.security.twoFactor}
    open={(status.required && !status.enabled) || !!recovery}
    status={<span className="fit-setting-status-pill" data-on={status.enabled || undefined}>
      {status.enabled ? t.security.twoFactorOn : t.security.twoFactorOff}
    </span>}>
      {error && <Notice status="alert">{error}</Notice>}
      {(simple || (status.required && status.enabled)) &&
        <p>{status.enabled ? t.security.twoFactorEnabled : t.security.twoFactorDisabled}</p>}
      {status.required && !status.enabled && <Notice>{t.security.twoFactorRequired}</Notice>}
      {recovery && <div className="flow notice">
        <p>{t.security.twoFactorRecovery}</p>
        <ul>{recovery.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      </div>}
      {!status.available && !status.enabled && <p>{t.security.twoFactorUnavailable}</p>}
      {(status.enabled ? !status.required : status.available) && <form method="post" className="flow" onSubmit={submit}>
        {(!secret || status.enabled) && <label>{t.security.oldPassword}
          <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
        </label>}
        {secret && <div className="flow notice">
          <p>{t.security.twoFactorKey}</p><code>{secret}</code>
        </div>}
        {(secret || status.enabled) && <label>{t.security.twoFactorCode}
          <input name="code" autoComplete="one-time-code" autoCapitalize="none"
            minLength={6} maxLength={secret ? 6 : 16} required />
        </label>}
        <div className="actions">
          <button className={status.enabled ? "danger-button" : "button"} disabled={busy} aria-busy={busy || undefined}>
            {status.enabled ? t.security.twoFactorDisable : secret ? t.security.twoFactorEnable : t.security.twoFactorSetup}
          </button>
          {secret && <button className="secondary" type="button" disabled={busy} onClick={() => setSecret(undefined)}>
            {t.security.cancel}
          </button>}
        </div>
      </form>}
      {confirmation}
  </SecurityDetail>;
}
