"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, formatPlanDate, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type WeighIn = components["schemas"]["WeighIn"];

// nnkienn: lưu cân nặng sau khi xác nhận mốc gần nhất nếu máy chủ yêu cầu
export function WeightJournal({ day, onWeightChange }: { day: string; onWeightChange: () => void }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [history, setHistory] = useState<WeighIn[]>();
  const [trend, setTrend] = useState<components["schemas"]["WeightTrend"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState<{ weight: string; previous: WeighIn }>();
  const [deletingDay, setDeletingDay] = useState<string>();
  const composer = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const number = new Intl.NumberFormat(locale);
  const signed = new Intl.NumberFormat(locale, { signDisplay: "exceptZero" });

  // nnkienn: hiển thị lịch sử và xu hướng cân tới ngày đã chọn, gần nhất trước
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const [result, change] = await Promise.all([
        browserApi.GET("/weight-logs", { params: { query: { through: day, limit: 10 } }, signal }).then(apiData),
        browserApi.GET("/weight-logs/trend", { params: { query: { through: day } }, signal }).then(apiData),
      ]);
      if (!signal?.aborted) {
        setHistory(result);
        setTrend(change);
      }
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, t.error));
    }
  }, [day, t.error]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: đặt tiêu điểm vào số cân và xóa lỗi từ lần nhập trước
  function openForm() {
    const dialog = composer.current;
    if (!dialog || dialog.open) return;
    setError("");
    setMessage("");
    dialog.showModal();
    dialog.querySelector("input")?.focus();
  }

  // nnkienn: trả tiêu điểm về nút ghi cân khi thoát hộp thoại
  function resetForm() {
    setConfirmation(undefined);
    setError("");
    composer.current?.querySelector("form")?.reset();
    trigger.current?.focus();
  }

  // nnkienn: gửi lại đúng mốc API vừa trả khi người dùng chấp nhận số cân mới
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const weight_kg = String(new FormData(event.currentTarget).get("weight"));
    const confirmed_previous = confirmation?.weight === weight_kg ? confirmation.previous : undefined;
    const params = { path: { day } };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await browserApi.PUT("/weight-logs/{day}", { params, body: { weight_kg, confirmed_previous } });
      if (result.response.status === 409 && result.error && "code" in result.error && result.error.code === "weight_confirmation_required") {
        setConfirmation({ weight: weight_kg, previous: result.error.previous });
        return;
      }
      apiData(result);
      onWeightChange();
      composer.current?.close();
      setMessage(copy.weightSaved);
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: yêu cầu xác nhận trước khi xóa một số cân đã nhập
  async function remove(record: WeighIn) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      apiData(await browserApi.DELETE("/weight-logs/{day}", { params: { path: { day: record.day } } }));
      setDeletingDay(undefined);
      onWeightChange();
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  const latest = history?.[0];
  return <section className="fit-nutrition-card fit-nutrition-weight" id="weight-entry" tabIndex={-1} aria-labelledby="weight-title">
    <header className="fit-weight-heading">
      <h2 id="weight-title">{copy.weight}</h2>
    </header>
    <div className="fit-nutrition-weight-summary" aria-live="polite">
      {latest ? <>
        <p>{copy.recentWeight}</p>
        <strong>{number.format(latest.weight_kg)} {copy.kg}</strong>
        <time dateTime={latest.day}>{formatPlanDate(latest.day, locale)}</time>
      </> : history && <p>{copy.weightEmpty}</p>}
    </div>
    <button type="button" className="secondary fit-weight-trigger" data-entry-open ref={trigger} onClick={openForm}
      aria-haspopup="dialog"><NavIcon name="weight" />{t.dashboard.logWeight}</button>
    {/* nnkienn: thẻ dao động cân hiện theo cờ backend, không nêu nguyên nhân riêng cho từng người */}
    {trend?.fluctuation && trend.day_change_kg != null && <aside className="fit-weight-insight" aria-label={copy.weight}>
      <strong>{copy.weightChange.replace("{amount}", signed.format(trend.day_change_kg))}</strong>
      <p>{copy.weightFluctuation}</p>
      <p>{trend.trend_kg != null ? copy.weightTrend.replace("{amount}", signed.format(trend.trend_kg)) : copy.weightTrendMissing}</p>
    </aside>}
    <dialog className="fit-weight-dialog" ref={composer} onClose={resetForm} onCancel={event => { if (busy) event.preventDefault(); }}
      aria-labelledby="weight-dialog-title">
      <header className="fit-weight-dialog-heading">
        <div>
          <h2 id="weight-dialog-title">{t.dashboard.logWeight}</h2>
          <time dateTime={day}>{formatPlanDate(day, locale)}</time>
          <p>{copy.weightBasis}</p>
        </div>
        <button className="secondary icon-button" type="button" aria-label={copy.closeWeight} disabled={busy} onClick={() => composer.current?.close()}><NavIcon name="close" /></button>
      </header>
      <form className="fit-weight-edit" onSubmit={save}>
        <label>{copy.weight}
          <span className="fit-weight-input">
            <input name="weight" type="number" inputMode="decimal" required min={30} max={250} step=".01"
              disabled={busy} onChange={() => setConfirmation(undefined)} aria-label={copy.weightValue}
              aria-describedby={confirmation ? "weight-confirmation" : undefined} />
            <span aria-hidden="true">{copy.kg}</span>
          </span>
        </label>
        {latest && !confirmation && <p className="fit-weight-last">{copy.recentWeight} <strong>{number.format(latest.weight_kg)} {copy.kg}</strong></p>}
        {confirmation && <p className="fit-weight-confirmation" id="weight-confirmation" role="status">
          {copy.weightConfirm.replace("{weight}", number.format(confirmation.previous.weight_kg)).replace("{newWeight}", number.format(Number(confirmation.weight)))}
        </p>}
        {error && <Notice status="alert">{error}</Notice>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => composer.current?.close()}>{copy.cancel}</button>
          <button className="button" disabled={busy}>{busy ? copy.working : confirmation ? copy.confirmWeight : copy.saveWeight}</button>
        </div>
      </form>
    </dialog>
    {error && deletingDay && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!history && !loadError && <Notice>{t.loading}</Notice>}
    {history && history.length > 0 && <details className="fit-nutrition-disclosure fit-weight-history">
      <summary className="fit-nutrition-toggle">{copy.weightHistory}</summary>
      <ul className="fit-nutrition-records">
      {history.map(record => <li key={record.day}>
        <span><strong>{number.format(record.weight_kg)} {copy.kg}</strong><br />
          <time className="muted" dateTime={record.day}>{formatPlanDate(record.day, locale)}</time></span>
        {deletingDay === record.day ? <div className="flow fit-weight-delete">
          <p role="status">{copy.confirmDelete}</p>
          <div className="actions">
            <button className="danger-button" disabled={busy} onClick={() => remove(record)}>{copy.remove}</button>
            <button className="secondary" disabled={busy} onClick={() => setDeletingDay(undefined)}>{copy.cancel}</button>
          </div>
        </div> : <button className="danger-button" disabled={busy} onClick={() => setDeletingDay(record.day)}>{copy.remove}</button>}
      </li>)}
      </ul>
    </details>}
  </section>;
}
