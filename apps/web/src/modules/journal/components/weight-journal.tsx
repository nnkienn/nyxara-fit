"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, FitApiError, formatPlanDate, quotaExceeded, weightInput, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { QuotaNotice } from "@/modules/settings/components/billing-plan";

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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAllWeights, setShowAllWeights] = useState(false);
  const weightPreviewLimit = 5;
  const composer = useRef<HTMLDialogElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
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
      const { weight_kg } = apiData(await browserApi.POST("/weight-logs/recognition/photo", {
        headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
      }));
      if (weight_kg == null) { setError(photo.invalid); return; }
      setWeight(weight_kg.toLocaleString(locale, { maximumFractionDigits: 20 }));
      setFromPhoto(true);
    } catch (failure) {
      if (quotaExceeded(failure)) { setPhotoQuota(true); return; }
      if (failure instanceof FitApiError && failure.status === 429) { setError(photo.limited); return; }
      setError(errorText(failure, photo.invalid, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: gửi lại đúng mốc API vừa trả khi người dùng chấp nhận số cân mới
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !weight_kg) return;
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
  const sparkPoints = history && history.length >= 2 ? (() => {
    const ordered = [...history].reverse();
    const values = ordered.map(item => item.weight_kg);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;
    return ordered.map((item, index) => ({
      x: 4 + (88 * index) / (ordered.length - 1),
      y: span === 0 ? 17 : 28 - ((item.weight_kg - min) / span) * 22,
    }));
  })() : undefined;
  const weight_kg = weightInput(weight);
  const invalid = !!weight && !weight_kg;
  const reviewing = simple || fromPhoto || !!confirmation;
  const form = <form className={simple ? "flow" : "fit-weight-edit"} onSubmit={save} aria-busy={busy}>
    <label className={simple ? undefined : "fit-weight-input"}>
      {simple ? copy.weightValue : <NavIcon name="weight" />}
      <input name="weight" inputMode="decimal" autoComplete="off" required placeholder={simple ? undefined : "—"}
        disabled={busy} value={weight} onChange={event => {
          setWeight(event.currentTarget.value);
          setFromPhoto(false);
          setConfirmation(undefined);
          setError("");
        }} aria-label={copy.weightValue} aria-invalid={invalid}
        aria-describedby={invalid ? "weight-invalid" : confirmation ? "weight-confirmation" : latest ? "weight-last" : undefined} />
      {!simple && <span aria-hidden="true">{copy.kg}</span>}
    </label>
    {latest && !confirmation && <p className="fit-weight-last" id="weight-last">
      <NavIcon name="history" />{copy.recentWeight} <strong>{number.format(latest.weight_kg)} {copy.kg}</strong>
    </p>}
    {!confirmation && (!simple || !weight) && !photoQuota && <>
      <input ref={filePicker} hidden type="file" accept="image/*" disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void recognizePhoto(file);
      }} />
      {simple && <p>{photo.hint}</p>}
      <button type="button" className={simple ? "secondary" : "fit-weight-photo"} disabled={busy}
        onClick={() => filePicker.current?.click()}>
        <NavIcon name={fromPhoto ? "check" : "camera"} />
        {simple ? photo.choose : <>
          <span aria-live="polite">
            <strong>{fromPhoto ? t.weightPhoto.review : photo.choose}</strong>
            {fromPhoto && <span className="sr-only">{weight} {copy.kg}</span>}
            {fromPhoto ? t.weightPhoto.check : photo.hint}
          </span>
          {fromPhoto ? <b>{t.weightPhoto.change}</b> : <NavIcon name="forward" />}
        </>}
      </button>
    </>}
    {photoQuota && (simple ? <Notice status="alert">{easy.billing.exhausted}</Notice> : <QuotaNotice />)}
    {confirmation ? <p className={simple ? undefined : "fit-weight-confirmation"} id="weight-confirmation" role="status">
      {copy.weightConfirm.replace("{weight}", number.format(confirmation.previous.weight_kg)).replace("{newWeight}", number.format(Number(confirmation.weight)))}
    </p> : simple && weight_kg && <Notice>
      {(fromPhoto ? easy.weightPhoto.review : easy.weightPhoto.confirm).replace("{weight}", number.format(Number(weight_kg)))}
    </Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {invalid ? <p id="weight-invalid" role="status">{copy.weightInvalid}</p>
      : !simple && !confirmation && <p className="fit-weight-basis">{copy.weightBasis}</p>}
    <div className={simple ? "flow" : "fit-weight-buttons"}>
      {simple && !weight ? <button type="button" className="secondary" disabled={busy} onClick={onBack}>{easy.back}</button>
        : <button type="button" className="secondary" disabled={busy} onClick={simple ? resetForm : () => composer.current?.close()}>{copy.cancel}</button>}
      {(!simple || weight) && <button className="button" disabled={busy || !weight_kg}>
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
    <header className="fit-weight-card-head">
      <div className="fit-weight-card-title">
        <span className="fit-weight-badge" aria-hidden="true"><NavIcon name="weight" /></span>
        <div>
          <h2 id="weight-title">{copy.weight}</h2>
          <p className="fit-weight-sub">
            {latest ? <>{copy.recentWeight} · <time dateTime={latest.day}>{formatPlanDate(latest.day, locale)}</time></>
              : history ? copy.weightEmpty : t.loading}
          </p>
        </div>
      </div>
      {history && history.length > 0 && <button type="button" className="text-button fit-weight-history-btn"
        aria-expanded={historyOpen} onClick={() => setHistoryOpen(open => !open)}>
        <span>{copy.history}</span>
        <NavIcon name="chevronDown" />
      </button>}
    </header>

    {latest && <div className="fit-weight-hero" aria-live="polite">
      <div className="fit-weight-hero-value">
        <strong>{number.format(latest.weight_kg)}</strong>
        <small>{copy.kg}</small>
      </div>
      {sparkPoints && <svg className="fit-weight-spark" viewBox="0 0 96 34" aria-hidden="true">
        <polyline points={sparkPoints.map(point => `${point.x},${point.y}`).join(" ")} />
        <circle cx={sparkPoints[sparkPoints.length - 1].x} cy={sparkPoints[sparkPoints.length - 1].y} r="3.5" />
      </svg>}
    </div>}

    {!trend?.fluctuation && trend?.trend_kg != null && <p className="fit-weight-trend-pill">
      {copy.weightTrend.replace("{amount}", signed.format(trend.trend_kg))}
    </p>}

    <button type="button" className="fit-weight-trigger" data-entry-open ref={trigger} onClick={openForm}
      aria-haspopup="dialog"><NavIcon name="plus" /><span>{t.dashboard.logWeight}</span></button>

    {/* nnkienn: thẻ dao động cân hiện theo cờ backend, không nêu nguyên nhân riêng cho từng người */}
    {trend?.fluctuation && trend.day_change_kg != null && <aside className="fit-weight-insight" aria-label={copy.weight}>
      <strong>{copy.weightChange.replace("{amount}", signed.format(trend.day_change_kg))}</strong>
      <p>{copy.weightFluctuation}</p>
      <p>{trend.trend_kg != null ? copy.weightTrend.replace("{amount}", signed.format(trend.trend_kg)) : copy.weightTrendMissing}</p>
    </aside>}

    <dialog className="fit-weight-dialog fit-weigh-in" ref={composer} onClose={resetForm} onCancel={event => { if (busy) event.preventDefault(); }}
      aria-labelledby="weight-dialog-title">
      <header className="fit-weight-dialog-heading">
        <div>
          <h2 id="weight-dialog-title">{t.dashboard.logWeight}</h2>
          <time dateTime={day}><NavIcon name="calendar" />{formatPlanDate(day, locale)}</time>
        </div>
        <button className="icon-button" type="button" aria-label={copy.closeWeight} disabled={busy} onClick={() => composer.current?.close()}><NavIcon name="close" /></button>
      </header>
      {form}
    </dialog>

    {error && deletingDay && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}

    {historyOpen && history && history.length > 0 && (() => {
      const hiddenWeights = Math.max(0, history.length - weightPreviewLimit);
      const visibleWeights = showAllWeights || hiddenWeights === 0 ? history : history.slice(0, weightPreviewLimit);
      return <div className="fit-weight-history">
        <h3>{copy.weightHistory}</h3>
        <ul className="fit-weight-records">
          {visibleWeights.map(record => <li key={record.day} data-deleting={deletingDay === record.day || undefined}>
            {deletingDay === record.day ? <div className="fit-weight-confirm">
              <p role="status">{copy.confirmDelete}</p>
              <div className="actions">
                <button type="button" className="danger-button" disabled={busy} onClick={() => remove(record)}>{copy.remove}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => setDeletingDay(undefined)}>{copy.cancel}</button>
              </div>
            </div> : <>
              <div className="fit-weight-record-info">
                <strong>{number.format(record.weight_kg)} {copy.kg}</strong>
                <time dateTime={record.day}>{formatPlanDate(record.day, locale)}</time>
              </div>
              <button type="button" className="fit-meal-icon-btn fit-meal-del-btn"
                aria-label={`${copy.remove} ${number.format(record.weight_kg)} ${copy.kg}, ${formatPlanDate(record.day, locale)}`}
                title={copy.remove} disabled={busy} onClick={() => setDeletingDay(record.day)}>
                <NavIcon name="trash" />
              </button>
            </>}
          </li>)}
        </ul>
        {hiddenWeights > 0 && <button type="button" className="fit-list-toggle" aria-expanded={showAllWeights}
          onClick={() => setShowAllWeights(value => !value)}>
          <span>{showAllWeights ? copy.showLess : copy.showMoreCount.replace("{count}", number.format(hiddenWeights))}</span>
          <NavIcon name="chevronDown" />
        </button>}
      </div>;
    })()}
  </section>;
}
