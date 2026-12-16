"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { apiData, formatPlanDate, waterProgressData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { notifyNotificationsChanged } from "@/modules/notifications/services/browser-push";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

const pageSize = 10;

// nnkienn: ly nước phẳng hai lớp đồng bộ nét bo tròn của bộ fitIcons và bảng màu theme.ts
function WaterGlass({ fill, next, disabled, label, onAdd }: {
  fill: number; next?: boolean; disabled?: boolean; label?: string; onAdd?: () => void;
}) {
  const id = useId();
  const clamped = Math.max(0, Math.min(1, fill));
  // nnkienn: mực nước nằm gọn trong lòng ly (y=7 đầy tới y=31.5 cạn)
  const topY = 31.5 - clamped * 24.5;
  const full = clamped >= 0.99;
  const hasWater = clamped > 0.01;
  const glass = <svg className="fit-glass-svg" viewBox="0 0 28 36" aria-hidden="true">
    <defs>
      <clipPath id={`${id}-in`}>
        <path d="M5.4 5.5 H22.6 L20.4 28.4 C20.2 30.3 18.7 31.6 16.8 31.6 H11.2 C9.3 31.6 7.8 30.3 7.6 28.4 Z" />
      </clipPath>
    </defs>
    {/* Nền ly mảnh đồng bộ màu bề mặt nước của hệ thiết kế */}
    <path className="fit-glass-fill" data-full={full || undefined}
      d="M4.2 5.2 C4.1 4.1 4.9 3.2 6 3.2 H22 C23.1 3.2 23.9 4.1 23.8 5.2 L21.5 29 C21.2 31.5 19.2 33.2 16.8 33.2 H11.2 C8.8 33.2 6.8 31.5 6.5 29 Z" />
    {/* Mực nước phẳng hai lớp màu thương hiệu */}
    {hasWater && <g clipPath={`url(#${id}-in)`}>
      <path className="fit-glass-water-soft"
        d={`M3 ${topY + .8} Q9 ${topY - 1.4} 14 ${topY + .4} T25 ${topY - .4} L25 34 L3 34 Z`} />
      <path className="fit-glass-water"
        d={`M3 ${topY + 1.4} Q9 ${topY + 3} 14 ${topY + 1.4} T25 ${topY + 1.4} L25 34 L3 34 Z`} />
    </g>}
    {/* Viền nét bo tròn 1.75px cùng ngôn ngữ fitIcons */}
    <path className="fit-glass-stroke" data-full={full || undefined}
      d="M4.2 5.2 C4.1 4.1 4.9 3.2 6 3.2 H22 C23.1 3.2 23.9 4.1 23.8 5.2 L21.5 29 C21.2 31.5 19.2 33.2 16.8 33.2 H11.2 C8.8 33.2 6.8 31.5 6.5 29 Z" />
    {next && !full && <path className="fit-glass-plus" d="M14 14.5 V22.5 M10 18.5 H18" />}
  </svg>;

  if (next && onAdd) {
    return <button type="button" className="fit-glass-slot fit-glass-next" disabled={disabled}
      aria-label={label} onClick={onAdd}>{glass}</button>;
  }
  return <span className="fit-glass-slot" data-full={full || undefined} aria-hidden="true">{glass}</span>;
}

// nnkienn: ghi, sửa và xóa nước uống, hiển thị tổng do backend trả
export function WaterJournal({ day, onChange }: { day: string; onChange: () => void }) {
  const { t, locale } = useFitCopy();
  const { dashboard: copy, journal } = t;
  const [data, setData] = useState<components["schemas"]["WaterDay"]>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<components["schemas"]["WaterEntry"]>();
  const [deletingId, setDeletingId] = useState<string>();
  const [limit, setLimit] = useState(pageSize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const pendingId = useRef<string>(undefined);
  const history = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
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

  function openDialog() {
    if (history.current?.open) return;
    setError("");
    setMessage("");
    setEditing(undefined);
    setDeletingId(undefined);
    setDialogOpen(true);
    history.current?.showModal();
  }

  function closeDialog() {
    if (!busy) history.current?.close();
  }

  function handleDialogClose() {
    setDialogOpen(false);
    setEditing(undefined);
    setDeletingId(undefined);
    setError("");
    trigger.current?.focus();
  }

  // nnkienn: giữ UUID khi thử lại, kể cả khi lần ghi trước đã tới máy chủ
  async function save(amount: number, form?: HTMLFormElement, targetId?: string) {
    if (writing.current || !Number.isFinite(amount) || amount < 1 || amount > 3000) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    const reached = !!data && data.remaining_ml <= 0;
    try {
      const entryId = targetId ?? (pendingId.current ??= crypto.randomUUID());
      apiData(await browserApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entryId } }, body: { day, amount_ml: amount },
      }));
      if (!targetId) pendingId.current = undefined;
      if (targetId) setEditing(undefined);
      setDeletingId(undefined);
      form?.reset();
      onChange();
      notifyNotificationsChanged();
      // nnkienn: chỉ ăn mừng khi lần ghi này đưa tổng nước qua mục tiêu do backend tính
      const next = await load();
      const crossed = !reached && !!next && next.remaining_ml <= 0;
      setMessage(crossed ? journal.waterCelebrate : copy.waterSaved);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // nnkienn: xóa lần ghi sau khi xác nhận tại dòng và lấy lại tổng chính thức từ API
  async function remove(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      apiData(await browserApi.DELETE("/water-logs/{entry_id}", { params: { path: { entry_id: id } } }));
      if (editing?.id === id) setEditing(undefined);
      setDeletingId(undefined);
      onChange();
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  const presets = data ? [...new Set([
    Math.max(50, Math.round(data.glass_ml / 2)),
    data.glass_ml,
    Math.min(3000, data.glass_ml * 2),
  ].filter(value => value >= 1 && value <= 3000))] : [];
  const doubleGlass = data ? Math.min(3000, data.glass_ml * 2) : 0;
  const nextGlassIndex = data ? data.glasses_ml.findIndex(ml => ml < data.glass_ml) : -1;
  const quickLabel = data ? copy.waterQuickAdd.replace("{amount}", number.format(data.glass_ml)) : copy.waterAdd;

  return <section className="fit-nutrition-water fit-nutrition-card fit-water-card" id="water-entry" tabIndex={-1} aria-labelledby="water-title">
    <header className="fit-water-card-head">
      <div className="fit-water-card-title">
        <span className="fit-water-badge" aria-hidden="true"><NavIcon name="water" /></span>
        <div>
          <h2 id="water-title">{copy.water}</h2>
          {data && <p className="fit-water-status" data-reached={data.remaining_ml <= 0 || undefined}>
            {data.remaining_ml <= 0 ? <><NavIcon name="check" />{copy.waterGoalReached}</>
              : copy.waterRemaining.replace("{amount}", number.format(data.remaining_ml))}
          </p>}
        </div>
      </div>
      <button ref={trigger} type="button" className="text-button fit-nutrition-action fit-water-history-btn"
        data-entry-open aria-haspopup="dialog" onClick={openDialog}>{journal.history}<NavIcon name="forward" /></button>
    </header>

    {data && <>
      <p className="fit-water-hero-total">
        <strong>{number.format(data.total_ml)}</strong>
        <span> / {number.format(data.goal_ml)} {copy.milliliter}</span>
      </p>

      {/* nnkienn: hàng ly phẳng đồng bộ nét fitIcons, chạm trực tiếp ly kế tiếp để ghi 1 ly */}
      <div className="fit-water-glasses">
        {data.glasses_ml.map((ml, index) => <WaterGlass key={index} fill={ml / data.glass_ml}
          next={index === nextGlassIndex} disabled={busy} label={quickLabel}
          onAdd={index === nextGlassIndex ? () => void save(data.glass_ml) : undefined} />)}
      </div>

      <div className="fit-water-card-actions">
        <button className="button fit-water-preset-main" type="button" disabled={busy} aria-disabled={busy || undefined}
          onClick={() => void save(data.glass_ml)} aria-label={quickLabel}>
          <NavIcon name="plus" />{copy.waterQuickAmount.replace("{amount}", number.format(data.glass_ml))}
        </button>
        {doubleGlass > data.glass_ml && <button className="secondary fit-water-preset" type="button" disabled={busy} aria-disabled={busy || undefined}
          onClick={() => void save(doubleGlass)}
          aria-label={copy.waterQuickAdd.replace("{amount}", number.format(doubleGlass))}>
          <NavIcon name="plus" />{copy.waterQuickAmount.replace("{amount}", number.format(doubleGlass))}
        </button>}
      </div>
    </>}

    {loadError && !dialogOpen && <div className="flow">
      <Notice status="alert">{loadError}</Notice>
      <button type="button" className="secondary" onClick={() => load()}>{t.retry}</button>
    </div>}
    {!data && !loadError && <div className="fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
    {error && !dialogOpen && <Notice status="alert">{error}</Notice>}
    {message && !dialogOpen && <Notice>{message}</Notice>}

    <dialog className="fit-weight-dialog fit-water-dialog" ref={history} aria-labelledby="water-history-title"
      onClick={event => { if (!busy && event.target === event.currentTarget) event.currentTarget.close(); }}
      onCancel={event => {
        if (busy) { event.preventDefault(); return; }
        if (editing || deletingId) {
          event.preventDefault();
          setEditing(undefined);
          setDeletingId(undefined);
          setError("");
        }
      }}
      onClose={handleDialogClose}>
      <header className="fit-weight-dialog-heading">
        <div>
          <h2 id="water-history-title">{copy.water}</h2>
          <time dateTime={day}><NavIcon name="calendar" />{formatPlanDate(day, locale)}</time>
        </div>
        <button className="icon-button" type="button" onClick={closeDialog}
          aria-label={journal.cancel} disabled={busy}><NavIcon name="close" /></button>
      </header>
      <div className="fit-water-body" aria-busy={busy}>
        {loadError ? <div className="flow">
          <Notice status="alert">{loadError}</Notice>
          <button type="button" className="secondary" onClick={() => load()}>{t.retry}</button>
        </div> : !data ? <div className="fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>
        : <>
          <section className="fit-water-overview" aria-live="polite">
            <div className="fit-water-overview-head">
              <p className="fit-water-total">
                <strong>{number.format(data.total_ml)}</strong>
                <span> / {number.format(data.goal_ml)} {copy.milliliter}</span>
              </p>
              <p className="fit-water-status" data-reached={data.remaining_ml <= 0 || undefined}>
                {data.remaining_ml <= 0 ? <><NavIcon name="check" />{copy.waterGoalReached}</>
                  : copy.waterRemaining.replace("{amount}", number.format(data.remaining_ml))}
              </p>
            </div>
            <div className="fit-water-glasses">
              {data.glasses_ml.map((ml, index) => <WaterGlass key={index} fill={ml / data.glass_ml}
                next={index === nextGlassIndex} disabled={busy} label={quickLabel}
                onAdd={index === nextGlassIndex ? () => void save(data.glass_ml) : undefined} />)}
            </div>
          </section>

          <section className="fit-water-add" aria-label={copy.waterAdd}>
            <div className="fit-water-presets">
              {presets.map(amount => <button key={amount} type="button"
                className={amount === data.glass_ml ? "button fit-water-preset-main" : "secondary fit-water-preset"}
                disabled={busy} onClick={() => void save(amount)}
                aria-label={copy.waterQuickAdd.replace("{amount}", number.format(amount))}>
                <NavIcon name="plus" />{copy.waterQuickAmount.replace("{amount}", number.format(amount))}
              </button>)}
            </div>
            <form className="fit-water-custom" onSubmit={event => {
              event.preventDefault();
              const form = event.currentTarget;
              void save(Number(new FormData(form).get("water")), form);
            }}>
              <label htmlFor="water-custom-input">{journal.customWater}</label>
              <div className="fit-water-custom-row">
                <div className="fit-water-input-wrap">
                  <input id="water-custom-input" name="water" type="number" inputMode="numeric"
                    min={1} max={3000} required disabled={busy} placeholder={String(data.glass_ml)} />
                  <span aria-hidden="true">{copy.milliliter}</span>
                </div>
                <button className="button fit-water-submit" disabled={busy}>{copy.waterAdd}</button>
              </div>
            </form>
          </section>

          {error && <Notice status="alert">{error}</Notice>}
          {message && <Notice>{message}</Notice>}

          <section className="fit-water-log" aria-labelledby="water-entries-heading">
            <div className="fit-water-log-head">
              <h3 id="water-entries-heading">{journal.waterEntries}</h3>
              {data.total > 0 && <span className="fit-water-count">{number.format(data.total)}</span>}
            </div>
            {data.entries.length === 0 ? <div className="fit-water-empty">
              <NavIcon name="water" />
              <p>{journal.waterEmpty}</p>
            </div> : <>
              <ul className="fit-water-entries">
                {data.entries.map(entry => {
                  const isEditing = editing?.id === entry.id;
                  const isDeleting = deletingId === entry.id;
                  return <li key={entry.id} data-editing={isEditing || undefined} data-deleting={isDeleting || undefined}>
                    {isEditing ? <form className="fit-water-inline-edit" onSubmit={event => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      void save(Number(new FormData(form).get("water")), form, entry.id);
                    }}>
                      <label htmlFor={`water-edit-${entry.id}`}>{copy.waterAmount}</label>
                      <div className="fit-water-custom-row">
                        <div className="fit-water-input-wrap">
                          <input id={`water-edit-${entry.id}`} name="water" type="number" inputMode="numeric"
                            min={1} max={3000} required autoFocus disabled={busy} defaultValue={entry.amount_ml} />
                          <span aria-hidden="true">{copy.milliliter}</span>
                        </div>
                        <button className="button fit-water-submit" disabled={busy}>{journal.save}</button>
                        <button type="button" className="secondary" disabled={busy}
                          onClick={() => { setEditing(undefined); setError(""); }}>{journal.cancel}</button>
                      </div>
                    </form> : isDeleting ? <div className="fit-water-inline-confirm" role="group" aria-label={journal.confirmDelete}>
                      <p>{journal.confirmDelete}</p>
                      <div className="actions">
                        <button type="button" className="danger-button" disabled={busy} autoFocus
                          onClick={() => void remove(entry.id)}>{journal.remove}</button>
                        <button type="button" className="secondary" disabled={busy}
                          onClick={() => setDeletingId(undefined)}>{journal.cancel}</button>
                      </div>
                    </div> : <>
                      <div className="fit-water-entry-info">
                        <span className="fit-water-entry-icon" aria-hidden="true"><NavIcon name="water" /></span>
                        <div>
                          <strong>{number.format(entry.amount_ml)} {copy.milliliter}</strong>
                          <time dateTime={entry.created_at}>{time.format(new Date(entry.created_at))}</time>
                        </div>
                      </div>
                      <div className="fit-water-entry-actions">
                        <button type="button" className="secondary" disabled={busy} onClick={() => {
                          setDeletingId(undefined);
                          setEditing(entry);
                          setError("");
                        }}>{journal.edit}</button>
                        <button type="button" className="icon-button fit-water-remove" disabled={busy}
                          aria-label={`${journal.remove} ${number.format(entry.amount_ml)} ${copy.milliliter}, ${time.format(new Date(entry.created_at))}`}
                          onClick={() => {
                            setEditing(undefined);
                            setDeletingId(entry.id);
                            setError("");
                          }}><NavIcon name="trash" /></button>
                      </div>
                    </>}
                  </li>;
                })}
              </ul>
              {data.total > limit && limit < 100 && <button type="button" className="secondary fit-water-more" disabled={busy}
                onClick={() => setLimit(current => current + pageSize)}>{journal.more}</button>}
            </>}
          </section>
        </>}
      </div>
    </dialog>
  </section>;
}
