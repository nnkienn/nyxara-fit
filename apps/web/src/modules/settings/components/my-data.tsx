import { useEffect, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { SettingAction } from "@/modules/account/components/settings-layout";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { startOAuth, type Provider } from "@/modules/auth/services/oauth";
import { withdrawConsent } from "../withdraw-consent";

// nnkienn: tải tệp riêng tư và xác thực lại trước khi xoá dữ liệu
export function MyData({ id, simple, withdraw, onWithdraw }: {
  id: string; simple: boolean; withdraw: boolean; onWithdraw: () => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.myData;
  const { requestConfirmation, confirmation } = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState("");
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [factor, setFactor] = useState(false);
  const [provider, setProvider] = useState<Provider>();

  useEffect(() => {
    setError("");
    if (!withdraw) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([browserApi.GET("/auth/methods", { signal }), browserApi.GET("/auth/2fa", { signal }),
      browserApi.GET("/auth/oauth/options", { signal })]).then(([credentials, mfa, available]) => {
      if (signal.aborted) return;
      const stored = apiData(credentials);
      const options = apiData(available);
      const providers = stored.providers.filter(value => options[value]);
      if (!stored.password && !stored.managed && !providers.length) {
        setError(t.security.providerRetry);
        return;
      }
      setFactor(apiData(mfa).enabled);
      setMethods({ ...stored, providers });
      setProvider(stored.password ? undefined : providers[0]);
    }).catch(failure => { if (!signal.aborted) setError(errorText(failure, t.error)); });
    return () => controller.abort();
  }, [attempt, withdraw, t.error, t.security.providerRetry]);

  // nnkienn: dùng phiên web hiện tại, chuyển nguyên tệp trả về cho trình duyệt
  async function download() {
    setBusy(true);
    setError("");
    try {
      const file = apiData(await browserApi.GET("/profiles/{profile_id}/data", {
        params: { path: { profile_id: id } }, parseAs: "blob",
      }));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "nyxara-fit.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: người dùng xác nhận lần cuối khi đã chọn cách đăng nhập lại
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!methods || busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (provider) {
        window.location.assign(await startOAuth(provider, "withdraw", "/app", locale, id));
      } else if (await requestConfirmation(copy.confirm, copy.withdraw, !simple)) {
        const code = String(fields.get("code") ?? "").trim();
        await withdrawConsent(id, locale, methods.managed ? { code } :
          { password: String(fields.get("password")), code: factor ? code : undefined });
      }
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className={simple ? "panel narrow flow" : "fit-setting-group"}>
    {simple && <h1 tabIndex={-1}>{withdraw ? copy.withdraw : copy.title}</h1>}
    {error && <Notice status="alert">{error}</Notice>}
    {!withdraw ? simple ? <>
      <fieldset className="flow"><legend>{t.choose}</legend>
        {(["download", "withdraw"] as const).map(key => <label key={key} className="check">
          <input type="radio" name="data" checked={choice === key} onChange={() => setChoice(key)} />{copy[key]}
        </label>)}
      </fieldset>
      <button className="button" disabled={!choice || busy} onClick={choice === "download" ? download : onWithdraw}>{t.coach.continue}</button>
    </> : <div className="fit-setting-list">
      <SettingAction icon="down" label={copy.download} disabled={busy} aria-busy={busy} onClick={download} />
      <SettingAction icon="trash" label={copy.withdraw} danger disabled={busy} onClick={onWithdraw} />
    </div> : <div className={simple ? "flow" : "fit-setting-card"}>
      <p>{copy.details}</p><p className={simple ? undefined : "muted"}>{copy.before}</p>
      {!methods ? error ? <button className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>
        : <Notice>{t.loading}</Notice> : <form method="post" className="flow" onSubmit={submit}>
        {methods.providers.length > 0 && <fieldset className="flow"><legend>{t.security.providerReauth}</legend>
          {methods.password && <label className="check"><input type="radio" name="method" checked={!provider}
            onChange={() => setProvider(undefined)} />{t.security.oldPassword}</label>}
          {methods.providers.map(value => <label key={value} className="check"><input type="radio" name="method"
            checked={provider === value} onChange={() => setProvider(value)} />{t.security[value]}</label>)}
        </fieldset>}
        {methods.managed && <><p>{copy.pairing}</p><label>{t.security.managedCode}
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required /></label></>}
        {!provider && methods.password && <label>{t.security.oldPassword}
          <input name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>}
        {!provider && factor && <label>{t.security.twoFactorCode}
          <input name="code" autoComplete="one-time-code" minLength={6} maxLength={16} required /></label>}
        <button className={simple || provider ? "button" : "danger-button"} disabled={busy}>{t.coach.continue}</button>
      </form>}
    </div>}
    {confirmation}
  </section>;
}
