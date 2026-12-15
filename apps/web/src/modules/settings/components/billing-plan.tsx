"use client";

import { useEffect, useState } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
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

  const quotaIcons = { photos: "camera", coach: "coach", estimates: "flame" } as const;
  const actions = [
    ...(data?.trial_available ? [{ label: copy.trial, run: trial }] : []),
    { label: copy.upgrade, run: () => setNotice(copy.soon) },
    { label: copy.copy, run: copyLink },
  ];
  const selected = actions.find(item => item.label === choice);

  if (simple) {
    return <section id="billing" className="panel setup-card flow">
      {confirmation}
      <h1 tabIndex={-1}>{labels.title}{data && <> · {copy[data.plan]}</>}</h1>
      {data ? <div className="flow">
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
        <fieldset className="flow"><legend>{t.choose}</legend>
          {actions.map(item => <label className="check" key={item.label}>
            <input type="radio" name="billing" checked={choice === item.label} onChange={() => setChoice(item.label)} />
            {item.label}
          </label>)}
        </fieldset>
        <button className="button" disabled={busy || !selected} onClick={selected?.run}>{t.coach.continue}</button>
      </div> : !error && <p role="status">{t.loading}</p>}
      {notice && <Notice>{notice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {!data && error && <button className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
    </section>;
  }

  return <section id="billing" className="fit-setting-group" aria-labelledby="fit-settings-billing">
    {confirmation}
    <h2 id="fit-settings-billing">{labels.title}</h2>
    {data ? <div className="fit-billing-card">
      <div className="fit-billing-head">
        <div className="fit-billing-plan-row">
          <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="flame" /></span>
          <div>
            <strong>{copy[data.plan]}</strong>
            {data.plan === "pro" && data.pro_until && <small>{copy.until} <time dateTime={data.pro_until}>
              {new Date(data.pro_until).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
            </time></small>}
          </div>
        </div>
        <span className="fit-plan-pill" data-pro={data.plan === "pro" || undefined}>{copy[data.plan]}</span>
      </div>

      <div className="flow" style={{ gap: ".5rem" }}>
        <span className="fit-billing-section-label">{labels.remaining}</span>
        <div className="fit-billing-quotas">
          {(["photos", "coach", "estimates"] as const).map(key => {
            const { remaining, limit } = data.quota[key];
            const ratio = limit > 0 ? Math.min(1, remaining / limit) : 0;
            return <div className="fit-quota-tile" key={key}>
              <span className="fit-quota-head"><NavIcon name={quotaIcons[key]} />{labels[key]}</span>
              <span className="fit-quota-val">{remaining}<small> / {limit}</small></span>
              <span className="fit-quota-bar" aria-hidden="true"><i style={{ transform: `scaleX(${ratio})` }} /></span>
            </div>;
          })}
        </div>
      </div>

      <div className="fit-billing-invite">
        <div className="fit-billing-invite-head">
          <strong>{copy.invite}</strong>
          <span className="fit-billing-invite-count">{copy.rewards} {data.rewarded_invites}/{data.max_invites}</span>
        </div>
        <p>{copy.inviteHint}</p>
        <div className="fit-billing-link-row">
          <a className="fit-billing-link-box" href={data.invite_url} title={data.invite_url}>{data.invite_url}</a>
          <button type="button" className="secondary fit-billing-copy-btn" disabled={busy} onClick={copyLink}>{copy.copy}</button>
        </div>
      </div>

      <div className="fit-billing-actions">
        {data.trial_available && <button type="button" className="button" disabled={busy} onClick={trial}>{copy.trial}</button>}
        <button type="button" className="secondary" disabled={busy} onClick={() => setNotice(copy.soon)}>{copy.upgrade}</button>
      </div>
    </div> : !error && <div className="fit-billing-card"><p role="status" className="muted">{t.loading}</p></div>}
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {!data && error && <button className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
  </section>;
}
