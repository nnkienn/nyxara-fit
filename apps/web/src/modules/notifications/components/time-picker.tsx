"use client";

import { useId, useMemo, useRef, useState } from "react";
import {
  formatClock, parseClock, reminderHours, reminderMinutes, stepClockMinute,
} from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: hộp thoại chọn giờ 24h dùng native <dialog>, đồng bộ sáng/tối và hỗ trợ Escape
export function TimePicker({
  id,
  label,
  value,
  fallback = "18:00",
  disabled = false,
  compact = false,
  simple = false,
  onChange,
}: {
  id?: string;
  label: string;
  value: string;
  fallback?: string;
  disabled?: boolean;
  compact?: boolean;
  simple?: boolean;
  onChange: (next: string) => void;
}) {
  const { t } = useFitCopy();
  const copy = t.settings.reminders;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => parseClock(value, fallback));

  const minuteChoices = useMemo(() => {
    if (reminderMinutes.includes(draft.minute)) return reminderMinutes;
    return [...reminderMinutes, draft.minute].sort((a, b) => a - b);
  }, [draft.minute]);

  function openDialog() {
    if (disabled || !dialog.current) return;
    const initial = parseClock(value, fallback);
    setDraft(initial);
    setOpen(true);
    if (!dialog.current.open) dialog.current.showModal();
    requestAnimationFrame(() => {
      const root = dialog.current;
      if (!root) return;
      root.querySelector<HTMLElement>('[data-hour-selected="true"]')?.scrollIntoView({ block: "center", behavior: "instant" });
      root.querySelector<HTMLElement>('[data-minute-selected="true"]')?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }

  function closeDialog() {
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
  }

  function apply() {
    onChange(formatClock(draft.hour, draft.minute));
    closeDialog();
  }

  const display = value || "--:--";
  const previewHour = String(draft.hour).padStart(2, "0");
  const previewMinute = String(draft.minute).padStart(2, "0");

  return <>
    <button
      id={id}
      type="button"
      className="fit-time-trigger"
      data-compact={compact || undefined}
      data-simple={simple || undefined}
      disabled={disabled}
      aria-label={`${label}: ${display}. ${copy.pickTime}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={openDialog}
    >
      <span className="fit-time-trigger-value">{display}</span>
      <span className="fit-time-trigger-icon" aria-hidden="true"><NavIcon name="history" /></span>
    </button>

    <dialog
      ref={dialog}
      className="fit-time-dialog"
      aria-labelledby={titleId}
      onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) closeDialog(); }}
    >
      <div className="fit-time-dialog-inner">
        <header className="fit-time-dialog-head">
          <h2 id={titleId}>{label}</h2>
          <button type="button" className="secondary icon-button fit-time-close" aria-label={t.journal.cancel}
            onClick={closeDialog}><NavIcon name="close" /></button>
        </header>

        <div className="fit-time-preview">
          <button type="button" className="fit-time-step" aria-label={copy.earlierMinute}
            onClick={() => setDraft(current => stepClockMinute(current.hour, current.minute, -1))}>
            <span aria-hidden="true">-1</span>
          </button>
          <div className="fit-time-readout" aria-live="polite" aria-atomic="true">
            <span>{previewHour}</span>
            <span className="fit-time-colon" aria-hidden="true">:</span>
            <span>{previewMinute}</span>
          </div>
          <button type="button" className="fit-time-step" aria-label={copy.laterMinute}
            onClick={() => setDraft(current => stepClockMinute(current.hour, current.minute, 1))}>
            <span aria-hidden="true">+1</span>
          </button>
        </div>

        <div className="fit-time-columns">
          <div className="fit-time-col">
            <span className="fit-time-col-label" id={`${titleId}-hour`}>{copy.hour}</span>
            <div className="fit-time-list" role="group" aria-labelledby={`${titleId}-hour`}>
              {reminderHours.map(hour => {
                const selected = draft.hour === hour;
                return <button key={hour} type="button" className="fit-time-option"
                  aria-pressed={selected} data-hour-selected={selected || undefined}
                  onClick={() => setDraft(current => ({ ...current, hour }))}>
                  {String(hour).padStart(2, "0")}
                </button>;
              })}
            </div>
          </div>

          <div className="fit-time-col">
            <span className="fit-time-col-label" id={`${titleId}-minute`}>{copy.minute}</span>
            <div className="fit-time-list" role="group" aria-labelledby={`${titleId}-minute`}>
              {minuteChoices.map(minute => {
                const selected = draft.minute === minute;
                return <button key={minute} type="button" className="fit-time-option"
                  aria-pressed={selected} data-minute-selected={selected || undefined}
                  onClick={() => setDraft(current => ({ ...current, minute }))}>
                  {String(minute).padStart(2, "0")}
                </button>;
              })}
            </div>
          </div>
        </div>

        <footer className="fit-time-dialog-actions">
          <button type="button" className="secondary" onClick={closeDialog}>{t.journal.cancel}</button>
          <button type="button" className="button" onClick={apply}>{copy.applyTime}</button>
        </footer>
      </div>
    </dialog>
  </>;
}
