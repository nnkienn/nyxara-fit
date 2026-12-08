"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { apiData, waterProgressData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

const pageSize = 10;

// nnkienn: ghi, sửa và xóa nước uống, hiển thị tổng do backend trả
export function WaterJournal({ day, onChange }: { day: string; onChange: () => void }) {
  const { t, locale } = useFitCopy();
  const { dashboard: copy, journal } = t;
  const [data, setData] = useState<components["schemas"]["WaterDay"]>();
  const [editing, setEditing] = useState<components["schemas"]["WaterEntry"]>();
  const [limit, setLimit] = useState(pageSize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [celebration, setCelebration] = useState(0);
  const pendingId = useRef<string>(undefined);
  const composer = useRef<HTMLDetailsElement>(null);
  const history = useRef<HTMLDialogElement>(null);
  const writing = useRef(false);
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });

  // nnkienn: tải tổng ngày và số lần người dùng muốn xem
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const result = waterProgressData(await browserApi.GET("/water-logs", { params: { query: { day, limit } }, signal }), copy.waterProgressError);
      if (!signal?.aborted) setData(result);
      return result;
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, copy.waterLoadError, t.offline));
    }
  }, [day, limit, copy.waterLoadError, copy.waterProgressError, t.offline]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: giữ UUID khi thử lại, kể cả khi lần ghi trước đã tới máy chủ
  async function save(amount: number, form?: HTMLFormElement) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    const reached = !!data && data.remaining_ml <= 0;
    try {
      const entryId = editing?.id ?? (pendingId.current ??= crypto.randomUUID());
      apiData(await browserApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entryId } }, body: { day, amount_ml: amount },
      }));
      if (!editing) pendingId.current = undefined;
      setEditing(undefined);
      form?.reset();
      if (composer.current) composer.current.open = false;
      onChange();
      // nnkienn: chỉ ăn mừng khi lần ghi này đưa tổng nước qua mục tiêu do backend tính
      const next = await load();
      const crossed = !reached && !!next && next.remaining_ml <= 0;
      if (crossed) setCelebration(current => current + 1);
      setMessage(crossed ? journal.waterCelebrate : copy.waterSaved);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // nnkienn: xóa lần ghi và lấy lại tổng chính thức sau khi API xác nhận
  async function remove(id: string) {
    if (busy || !window.confirm(journal.confirmDelete)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      apiData(await browserApi.DELETE("/water-logs/{entry_id}", { params: { path: { entry_id: id } } }));
      if (editing?.id === id) setEditing(undefined);
      onChange();
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="fit-nutrition-water" id="water-entry" tabIndex={-1} aria-labelledby="water-title">
    <header className="fit-nutrition-section-heading"><h2 id="water-title">{copy.water}</h2>
      <button type="button" className="text-button fit-nutrition-action" data-entry-open aria-haspopup="dialog"
        onClick={() => { if (!history.current?.open) history.current?.showModal(); }}>{journal.history}</button>
    </header>
    {data && <div className="fit-nutrition-card fit-nutrition-water-summary">
      <span className="dashboard-chip" data-tone="water"><NavIcon name="water" /></span>
      <div>
        <p className="fit-nutrition-stat"><strong>{number.format(data.total_ml)}</strong> / {number.format(data.goal_ml)}&nbsp;<small>{copy.milliliter}</small></p>
        {data.remaining_ml <= 0 && <span className="fit-water-goal" aria-hidden="true">✓ {copy.waterGoalReached}</span>}
        <p className="sr-only">{data.remaining_ml > 0 ? copy.waterRemaining.replace("{amount}", number.format(data.remaining_ml)) : copy.waterGoalReached}</p>
      </div>
      <button className="secondary fit-water-quick" type="button" disabled={busy || !!editing} onClick={() => save(data.glass_ml)}
        aria-label={copy.waterQuickAdd.replace("{amount}", number.format(data.glass_ml))}>+ {number.format(data.glass_ml)}</button>
      {/* nnkienn: hàng ly nước dùng chung với Hôm nay, ly mới rót đầy khi ghi thêm */}
      {celebration > 0 && <span className="fit-water-burst" key={celebration} aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => <span key={index} style={{ "--i": index } as CSSProperties} />)}
      </span>}
      <span className="dashboard-glass-row" aria-hidden="true">
        {data.glasses_ml.map((ml, index) => <span key={index} style={{ "--glass-fill": ml / data.glass_ml } as CSSProperties} />)}
      </span>
    </div>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!data && !loadError && <div className="fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    <dialog className="fit-weight-dialog" ref={history} aria-labelledby="water-history-title"
      onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setEditing(undefined)}>
      <header className="fit-weight-dialog-heading">
        <h2 id="water-history-title">{journal.waterEntries}</h2>
        <button className="secondary icon-button" type="button" onClick={() => history.current?.close()}
          aria-label={journal.cancel} disabled={busy}>×</button>
      </header>
      <div className="flow fit-meal-dialog-body">
    <details className="fit-nutrition-disclosure" ref={composer}>
      <summary className="fit-nutrition-toggle">{editing ? `${journal.edit} · ${copy.water}` : journal.customWater}</summary>
      <form className="flow fit-nutrition-form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        void save(Number(new FormData(form).get("water")), form);
      }} key={editing?.id ?? "new"}>
      <label>{copy.waterAmount}<input name="water" type="number" inputMode="numeric" defaultValue={editing?.amount_ml} min={1} max={3000} required disabled={busy} /></label>
      <div className="actions">
        <button className="button" disabled={busy}>{editing ? journal.save : copy.waterAdd}</button>
        {editing && <button className="secondary" type="button" disabled={busy} onClick={() => setEditing(undefined)}>{journal.cancel}</button>}
      </div>
      </form>
    </details>
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {data?.entries.length === 0 && <p className="fit-nutrition-empty">{journal.waterEmpty}</p>}
    {data && data.entries.length > 0 && <>
      <ul className="fit-nutrition-records">
      {data.entries.map(entry => <li key={entry.id}>
        <span><strong>{number.format(entry.amount_ml)} {copy.milliliter}</strong><br />
          <time className="muted" dateTime={entry.created_at}>{time.format(new Date(entry.created_at))}</time></span>
        <div className="actions">
          <button className="secondary" disabled={busy} onClick={() => {
            setEditing(entry);
            if (composer.current) {
              composer.current.open = true;
              composer.current.querySelector("summary")?.focus();
            }
          }}>{journal.edit}</button>
          <button className="danger-button" disabled={busy} onClick={() => remove(entry.id)}>{journal.remove}</button>
        </div>
      </li>)}
      </ul>
    {data && data.total > limit && limit < 100 && <button className="secondary" disabled={busy} onClick={() => setLimit(current => current + pageSize)}>{journal.more}</button>}
    </>}
      </div>
    </dialog>
  </section>;
}
