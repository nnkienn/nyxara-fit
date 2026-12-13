"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, formatPlanDate, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { QuotaNotice, quotaExceeded } from "@/modules/settings/components/billing-plan";

type WeighIn = components["schemas"]["WeighIn"];

// nnkienn: chỉ gửi điểm ảnh đã thu nhỏ, bỏ EXIF và tên tệp trước khi tải lên
async function scaleImage(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!image || image.size > 1_000_000) throw new Error();
  return image;
}

// nnkienn: lưu cân nặng sau khi xác nhận mốc gần nhất nếu máy chủ yêu cầu
export function WeightJournal({ day, onWeightChange, simple = false, onBack }: {
  day: string; onWeightChange?: () => void; simple?: boolean; onBack?: () => void;
}) {
  const { t, easy, locale } = useFitCopy();
  const photo = simple ? easy.weightPhoto : t.weightPhoto;
  const [weight, setWeight] = useState("");
  const [fromPhoto, setFromPhoto] = useState(false);
  const [photoQuota, setPhotoQuota] = useState(false);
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
    if (simple) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, simple]);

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
    setWeight("");
    setFromPhoto(false);
    setPhotoQuota(false);
    trigger.current?.focus();
  }

  // nnkienn: đọc ảnh vào ô sửa, không ghi nhật ký khi chưa được xác nhận
  async function recognizePhoto(file: File) {
    if (busy) return;
    setBusy(true);
    setError("");
    setPhotoQuota(false);
    setConfirmation(undefined);
    if (fromPhoto) setWeight("");
    setFromPhoto(false);
    try {
      const image = await scaleImage(file);
      const result = await browserApi.POST("/weight-logs/recognition/photo", {
        headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
      });
      if (quotaExceeded(result.error)) { setPhotoQuota(true); return; }
      if (result.response.status === 429) { setError(photo.limited); return; }
      const { weight_kg } = apiData(result);
      if (weight_kg == null) { setError(photo.invalid); return; }
      setWeight(String(weight_kg));
      setFromPhoto(true);
    } catch (failure) {
      setError(errorText(failure, photo.invalid, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: gửi lại đúng mốc API vừa trả khi người dùng chấp nhận số cân mới
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const weight_kg = weight;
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
      onWeightChange?.();
      composer.current?.close();
      setMessage(copy.weightSaved);
      if (!simple) await load();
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
      onWeightChange?.();
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  const latest = history?.[0];
  const reviewing = simple || fromPhoto || !!confirmation;
  const form = <form className={simple ? "flow" : "fit-weight-edit"} onSubmit={save} aria-busy={busy}>
    <label>{simple ? copy.weightValue : copy.weight}
      <span className={simple ? undefined : "fit-weight-input"}>
        <input name="weight" type="number" inputMode="decimal" required min={30} max={250} step=".01"
          disabled={busy} value={weight} onChange={event => {
            setWeight(event.currentTarget.value);
            setFromPhoto(false);
            setConfirmation(undefined);
            setError("");
          }} aria-label={copy.weightValue} aria-describedby={confirmation ? "weight-confirmation" : undefined} />
        {!simple && <span aria-hidden="true">{copy.kg}</span>}
      </span>
    </label>
    {latest && !confirmation && <p className="fit-weight-last">{copy.recentWeight} <strong>{number.format(latest.weight_kg)} {copy.kg}</strong></p>}
    {!confirmation && (!simple || !weight) && !photoQuota && <div className="flow">
      <p id="weight-photo-hint">{photo.hint}</p>
      <input id="weight-photo" className="fit-meal-photo-input" type="file" accept="image/*"
        aria-describedby="weight-photo-hint" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void recognizePhoto(file);
        }} />
      <label className="secondary fit-meal-photo-label" htmlFor="weight-photo"><NavIcon name="camera" />{photo.choose}</label>
    </div>}
    {photoQuota && (simple ? <Notice status="alert">{easy.billing.exhausted}</Notice> : <QuotaNotice />)}
    {confirmation ? <p className={simple ? undefined : "fit-weight-confirmation"} id="weight-confirmation" role="status">
      {copy.weightConfirm.replace("{weight}", number.format(confirmation.previous.weight_kg)).replace("{newWeight}", number.format(Number(confirmation.weight)))}
    </p> : reviewing && weight && <Notice>
      {(fromPhoto ? photo.review : easy.weightPhoto.confirm).replace("{weight}", number.format(Number(weight)))}
    </Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    <div className={simple ? "flow" : "actions"}>
      {simple && !weight ? <button type="button" className="secondary" disabled={busy} onClick={onBack}>{easy.back}</button>
        : <button type="button" className="secondary" disabled={busy} onClick={simple ? resetForm : () => composer.current?.close()}>{copy.cancel}</button>}
      {(!simple || weight) && <button className="button" disabled={busy || !weight}>
        {busy ? copy.working : reviewing ? copy.confirmWeight : copy.saveWeight}
      </button>}
    </div>
    {simple && busy && !weight && <Notice>{copy.working}</Notice>}
  </form>;

  if (simple) return <section className="panel narrow flow" id="weight-entry">
      <h1>{t.dashboard.logWeight}</h1>
      <time dateTime={day}>{formatPlanDate(day, locale)}</time>
      {message ? <><Notice>{message}</Notice><button className="button" onClick={onBack}>{easy.done}</button></> : form}
  </section>;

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
      {form}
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
