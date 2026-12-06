"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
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
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });

  // nnkienn: tải tổng ngày và số lần người dùng muốn xem
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const result = apiData(await browserApi.GET("/water-logs", { params: { query: { day, limit } }, signal }));
      if (!signal?.aborted) setData(result);
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, copy.waterLoadError));
    }
  }, [day, limit, copy.waterLoadError]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: giữ UUID khi thử lại, kể cả khi lần ghi trước đã tới máy chủ
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const amount = Number(new FormData(form).get("water"));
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
      form.reset();
      setMessage(copy.waterSaved);
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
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

  return <section className="panel flow" aria-labelledby="water-title">
    <h2 id="water-title">{copy.water}</h2>
    {data && <p className="fit-water-total">{number.format(data.total_ml)} <small>{copy.milliliter}</small></p>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!data && !loadError && <Notice>{t.loading}</Notice>}
    <form className="flow" onSubmit={save} key={editing?.id ?? "new"}>
      <label>{copy.waterAmount}<input name="water" type="number" inputMode="numeric" defaultValue={editing?.amount_ml} min={1} max={3000} required disabled={busy} /></label>
      <div className="actions">
        <button className="button" disabled={busy}>{editing ? journal.save : copy.waterAdd}</button>
        {editing && <button className="secondary" type="button" disabled={busy} onClick={() => setEditing(undefined)}>{journal.cancel}</button>}
      </div>
    </form>
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {data && data.entries.length > 0 && <ul className="fit-device-list">
      {data.entries.map(entry => <li key={entry.id}>
        <span><strong>{number.format(entry.amount_ml)} {copy.milliliter}</strong><br />
          <time className="muted" dateTime={entry.created_at}>{time.format(new Date(entry.created_at))}</time></span>
        <div className="actions">
          <button className="secondary" disabled={busy} onClick={() => setEditing(entry)}>{journal.edit}</button>
          <button className="secondary" disabled={busy} onClick={() => remove(entry.id)}>{journal.remove}</button>
        </div>
      </li>)}
    </ul>}
    {data && data.total > limit && limit < 100 && <button className="secondary" disabled={busy} onClick={() => setLimit(current => current + pageSize)}>{journal.more}</button>}
  </section>;
}
