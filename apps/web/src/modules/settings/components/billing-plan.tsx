"use client";

import { useEffect, useState } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";

// nnkienn: chỉ gợi ý xem gói khi hết lượt ngày
export function quotaExceeded(error: unknown) {
  const body = error instanceof FitApiError ? error.body : error;
  return !!body && typeof body === "object" && "code" in body && body.code === "ai_quota_exceeded";
}

// nnkienn: mở thẳng phần dùng thử từ chỗ hết lượt
export function QuotaNotice() {
  const { t } = useFitCopy();
  return <Notice status="alert">{t.billing.exhausted} <Link href="/account#billing">{t.billing.view}</Link></Notice>;
}

// nnkienn: hiển thị gói và lượt do máy chủ tính, xác nhận trước khi dùng thử
export function BillingPlan({ simple = false }: { simple?: boolean }) {
  const { t, easy, locale } = useFitCopy();
  const copy = t.billing;
  const labels = simple ? easy.billing : copy;
  const [data, setData] = useState<components["schemas"]["BillingPlan"]>();
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { requestConfirmation, confirmation } = useConfirmation();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/billing/plan", { signal }).then(apiData).then(plan => {
      if (!signal.aborted) setData(plan);
    }).catch(failure => { if (!signal.aborted) setError(errorText(failure, t.error, t.offline)); });
    return () => controller.abort();
  }, [attempt, t]);

  // nnkienn: chỉ đổi gói sau khi máy chủ chấp nhận
  async function trial() {
    if (busy || !await requestConfirmation(copy.confirm, copy.trial, false, { description: copy.trialHint })) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setData(apiData(await browserApi.POST("/billing/trial")));
      setChoice("");
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) setAttempt(n => n + 1);
      else setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: sao chép đúng liên kết do máy chủ cấp
  async function copyLink() {
    if (!data) return;
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(data.invite_url);
      setNotice(copy.copied);
    } catch {
      setError(t.error);
    }
  }

  const actions = [
    ...(data?.trial_available ? [{ label: copy.trial, run: trial }] : []),
    { label: copy.upgrade, run: () => setNotice(copy.soon) },
    { label: copy.copy, run: copyLink },
  ];
  const selected = actions.find(item => item.label === choice);
  return <section id="billing" className={simple ? "panel setup-card flow" : "fit-setting-group"}>
    {confirmation}
    <h2>{labels.title}{data && <> · {copy[data.plan]}</>}</h2>
    {data ? <div className={simple ? "flow" : "panel flow"}>
      {data.plan === "pro" && data.pro_until && <p>{copy.until} <time dateTime={data.pro_until}>
        {new Date(data.pro_until).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
      </time></p>}
      <strong>{labels.remaining}</strong>
      {(["photos", "coach", "estimates"] as const).map(key => <div key={key}
        style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
        <span>{labels[key]}</span><strong>{data.quota[key].remaining}/{data.quota[key].limit}</strong>
      </div>)}
      <strong>{copy.invite} · {copy.rewards} {data.rewarded_invites}/{data.max_invites}</strong>
      <p>{copy.inviteHint}</p>
      <a href={data.invite_url} style={{ overflowWrap: "anywhere" }}>{data.invite_url}</a>
      {simple ? <>
        <fieldset className="flow"><legend>{t.choose}</legend>
          {actions.map(item => <label className="check" key={item.label}>
            <input type="radio" name="billing" checked={choice === item.label} onChange={() => setChoice(item.label)} />
            {item.label}
          </label>)}
        </fieldset>
        <button className="button" disabled={busy || !selected} onClick={selected?.run}>{t.coach.continue}</button>
      </> : <div className="actions">{actions.map(item => <button key={item.label}
        className={item.label === copy.trial ? "button" : "secondary"} disabled={busy} onClick={item.run}>{item.label}</button>)}</div>}
    </div> : !error && <p role="status">{t.loading}</p>}
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {!data && error && <button className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
  </section>;
}
