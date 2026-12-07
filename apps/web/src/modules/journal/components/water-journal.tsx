"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiData, waterProgressData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

const pageSize = 10;

// nnkienn: ghi, sửa và xóa nước uống, hiển thị tổng do backend trả
export function WaterJournal({ day }: { day: string }) {
  const { t, locale } = useFitCopy();
  const { dashboard: copy, journal } = t;
  const [data, setData] = useState<components["schemas"]["WaterDay"]>();
  const [editing, setEditing] = useState<components["schemas"]["WaterEntry"]>();
  const [limit, setLimit] = useState(pageSize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const pendingId = useRef<string>(undefined);
  const composer = useRef<HTMLDetailsElement>(null);
  const writing = useRef(false);
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });

  // nnkienn: tải tổng ngày và số lần người dùng muốn xem
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const result = waterProgressData(await browserApi.GET("/water-logs", { params: { query: { day, limit } }, signal }), copy.waterProgressError);
      if (!signal?.aborted) setData(result);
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
    try {
      const entryId = editing?.id ?? (pendingId.current ??= crypto.randomUUID());
      apiData(await browserApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entryId } }, body: { day, amount_ml: amount },
      }));
      if (!editing) pendingId.current = undefined;
      setEditing(undefined);
      form?.reset();
      if (composer.current) composer.current.open = false;
      setMessage(copy.waterSaved);
      await load();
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
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="fit-nutrition-card fit-nutrition-water" id="water-entry" tabIndex={-1} aria-labelledby="water-title">
    <header className="fit-nutrition-section-heading"><h2 id="water-title">{copy.water}</h2></header>
    {data && <div className="fit-nutrition-water-summary">
      <p className="fit-nutrition-stat"><strong>{number.format(data.total_ml)}</strong> / {number.format(data.goal_ml)} <small>{copy.milliliter}</small></p>
      <meter min={0} max={data.goal_ml} value={data.total_ml} aria-label={copy.water} />
      <p>{data.remaining_ml > 0 ? copy.waterRemaining.replace("{amount}", number.format(data.remaining_ml)) : copy.waterGoalReached}</p>
    </div>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!data && !loadError && <div className="fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
    {data && !editing && <button className="secondary fit-water-quick" type="button" disabled={busy} onClick={() => save(data.glass_ml)}>
      <span aria-hidden="true">+</span>{copy.waterQuickAdd.replace("{amount}", number.format(data.glass_ml))}
    </button>}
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
    {data && data.entries.length > 0 && <details className="fit-nutrition-disclosure">
      <summary className="fit-nutrition-toggle">{journal.waterEntries} <span className="fit-nutrition-count">{number.format(data.total)}</span></summary>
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
    </details>}
  </section>;
}
