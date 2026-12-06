"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiData, formatPlanDate, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type WeighIn = components["schemas"]["WeighIn"];

// nnkienn: lưu cân nặng sau khi xác nhận mốc gần nhất nếu máy chủ yêu cầu
export function WeightJournal({ day }: { day: string }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [history, setHistory] = useState<WeighIn[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const number = new Intl.NumberFormat(locale);

  // nnkienn: hiển thị lịch sử tới ngày đã chọn, gần nhất trước
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const result = apiData(await browserApi.GET("/weight-logs", { params: { query: { through: day, limit: 10 } }, signal }));
      if (!signal?.aborted) setHistory(result);
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, t.error));
    }
  }, [day, t.error]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: gửi lại đúng mốc API vừa trả khi người dùng chấp nhận số cân mới
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const weight_kg = String(new FormData(form).get("weight"));
    const params = { path: { day } };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await browserApi.PUT("/weight-logs/{day}", { params, body: { weight_kg } });
      if (result.response.status === 409 && result.error && "code" in result.error && result.error.code === "weight_confirmation_required") {
        const previous = result.error.previous;
        if (!window.confirm(copy.weightConfirm.replace("{weight}", number.format(previous.weight_kg))
          .replace("{newWeight}", number.format(Number(weight_kg))))) return;
        apiData(await browserApi.PUT("/weight-logs/{day}", { params, body: { weight_kg, confirmed_previous: previous } }));
      } else apiData(result);
      form.reset();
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
    if (busy || !window.confirm(copy.confirmDelete)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      apiData(await browserApi.DELETE("/weight-logs/{day}", { params: { path: { day: record.day } } }));
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel flow" aria-labelledby="weight-title">
    <h2 id="weight-title">{copy.weight}</h2>
    <form className="flow" onSubmit={save}>
      <label>{copy.weightValue}<input name="weight" type="number" inputMode="decimal" required min={30} max={250} step=".01" disabled={busy} /></label>
      <button className="button" disabled={busy}>{copy.saveWeight}</button>
    </form>
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!history && !loadError && <Notice>{t.loading}</Notice>}
    {history?.length === 0 && <p className="muted">{copy.weightEmpty}</p>}
    {history && history.length > 0 && <ul className="fit-device-list">
      {history.map(record => <li key={record.day}>
        <span><strong>{number.format(record.weight_kg)} {copy.kg}</strong><br />
          <time className="muted" dateTime={record.day}>{formatPlanDate(record.day, locale)}</time></span>
        <button className="secondary" disabled={busy} onClick={() => remove(record)}>{copy.remove}</button>
      </li>)}
    </ul>}
  </section>;
}
