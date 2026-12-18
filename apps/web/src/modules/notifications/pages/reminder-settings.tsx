"use client";

import { useEffect, useState } from "react";
import {
  apiData, checkinQuickTimes, reminderActions, reminderForm,
  reminderFormChanged, reminderQuickTimes, reminderSummary, validReminder,
  type ReminderAction, type ReminderForm, type ReminderView,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { SettingAction } from "@/modules/account/components/settings-layout";
import { TimePicker } from "../components/time-picker";
import { browserSubscription, clearBrowserPush, detectPushSupport, enableBrowserPush, flushPendingDisable, notifyNotificationsChanged } from "../services/browser-push";
import "../reminders.css";

// nnkienn: định dạng thời điểm nhắc hoặc tạm dừng theo đúng múi giờ của hồ sơ
function formatReminderMoment(iso: string, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone,
  }).format(new Date(iso));
}

// nnkienn: hiển thị trạng thái máy thật, tách quyền hệ điều hành khỏi ý muốn nhận
export function ReminderSettings({ profile, simple }: { profile: string; simple: boolean }) {
  const { t, locale } = useFitCopy();
  const copy = t.settings.reminders;
  const { requestConfirmation, confirmation } = useConfirmation();
  const [view, setView] = useState<ReminderView>();
  const [form, setForm] = useState<ReminderForm>();
  const [issue, setIssue] = useState<ReturnType<typeof detectPushSupport>>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<ReminderAction>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let loadedRevision: number | undefined;
    // nnkienn: đối chiếu lại khi người dùng đổi quyền ở ngoài trình duyệt
    async function refresh() {
      setIssue(detectPushSupport());
      try {
        await flushPendingDisable();
        const state = apiData(await browserApi.GET("/me/notification-preferences", { signal }));
        const active = !state.this_device || Boolean(await browserSubscription());
        if (signal.aborted) return;
        setMissing(!active || !("Notification" in window) || Notification.permission !== "granted");
        setView(state);
        setNotice(value => value === copy.offline ? "" : value);
        if (loadedRevision !== state.revision) {
          loadedRevision = state.revision;
          setForm(reminderForm(state, locale));
          setSelected(undefined);
        }
        setError("");
      } catch (failure) {
        if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
      }
    }
    void refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt, locale, t, copy.offline]);

  // nnkienn: chỉ bấm bật mới hỏi quyền, xác nhận trước khi chuyển máy
  async function change(action: ReminderAction) {
    if (!view || !form || busy) return;
    if ((action === "enable" || action === "save") && !validReminder(form)) {
      setError(copy.invalid);
      return;
    }
    if (simple || action === "disable_all" || (action === "enable" && view.enabled && !view.this_device)) {
      if (!await requestConfirmation(copy.confirm, copy[action], false,
        { description: view.enabled && !view.this_device ? copy.change : copy.hint })) return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const revision = view.revision;
      if (action === "enable") {
        if (!view.public_key || !await enableBrowserPush(view.public_key, revision, form)) {
          setError(Notification.permission === "denied" ? copy.blocked : copy.undecided);
          setIssue(detectPushSupport());
          return;
        }
      } else {
        const disable = action === "disable_device" || action === "disable_all";
        if (disable) {
          localStorage.setItem("fit.pending-disable", [profile, revision, action].join("/"));
          if (view.this_device) await clearBrowserPush();
          setNotice(copy.offline);
          setView(undefined);
          if (!navigator.onLine) return;
          await flushPendingDisable();
        } else {
          apiData(await browserApi.PATCH("/me/notification-preferences", {
            body: { action, revision, form: action === "save" ? form : undefined },
          }));
        }
      }
      setNotice(copy.saved);
      notifyNotificationsChanged();
      setAttempt(n => n + 1);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  function toggleWeekday(day: number, checked: boolean) {
    if (!form) return;
    const next = checked
      ? [...new Set([...form.weekdays, day])].sort((a, b) => a - b)
      : form.weekdays.filter(value => value !== day);
    setForm({ ...form, weekdays: next });
  }

  const defaults = view?.defaults;
  const defaultCheckin = defaults?.daily_checkin ?? true;
  const defaultCheckinTime = defaults?.daily_checkin_time ?? "20:30";
  const defaultQuietStart = defaults?.quiet_start ?? "22:00";
  const defaultQuietEnd = defaults?.quiet_end ?? "07:00";
  const problem = !view?.public_key ? copy.unavailable : issue && copy[issue];
  const actions = view ? reminderActions(view) : [];
  if (missing && view?.this_device && !actions.includes("enable")) actions.unshift("enable");
  const available = actions.filter(item => item !== "enable" || !problem);

  // nnkienn: giữ luồng Chế độ Đơn giản 1 việc rõ ràng, chữ lớn và xác nhận trước khi thực hiện
  if (simple) {
    return <section className="panel setup-card flow">
      <h1>{copy.title}</h1>
      {confirmation}
      {error && <Notice status="alert">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {error && <button type="button" className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
      {view && form ? <>
        <h2>{copy.workout}</h2>
        <p>{copy.hint}</p>
        <p role="status" style={{ whiteSpace: "pre-line" }}>{reminderSummary(view, locale, copy)}</p>
        {problem && <Notice>{problem}</Notice>}
        <fieldset className="flow" disabled={busy}>
          <legend>{copy.time} · {view.timezone}</legend>
          <TimePicker label={copy.time} value={form.preferred_time} disabled={busy} simple
            onChange={preferred_time => setForm({ ...form, preferred_time })} />
          <fieldset className="flow">
            <legend>{copy.days}</legend>
            <div className="actions">
              {copy.weekdays.map((name, day) => <label key={name} className="check">
                <input type="checkbox" checked={form.weekdays.includes(day)}
                  onChange={event => toggleWeekday(day, event.target.checked)} />{name}
              </label>)}
            </div>
          </fieldset>
          <label className="check"><input type="checkbox" checked={form.stories}
            onChange={event => setForm({ ...form, stories: event.target.checked })} />{copy.stories}</label>
          <p className="muted">{copy.storyHint}</p>
          <label className="check"><input type="checkbox" checked={form.daily_checkin ?? defaultCheckin}
            onChange={event => setForm({ ...form, daily_checkin: event.target.checked })} />{copy.checkinToggle}</label>
          <p className="muted">{copy.checkinHint}</p>
          {(form.daily_checkin ?? defaultCheckin) && <div className="flow">
            <span>{copy.checkinTime}</span>
            <TimePicker label={copy.checkinTime} value={form.daily_checkin_time ?? defaultCheckinTime}
              fallback={defaultCheckinTime} disabled={busy} simple
              onChange={daily_checkin_time => setForm({ ...form, daily_checkin_time })} />
          </div>}
          <label className="check"><input type="checkbox" checked={form.quiet_start !== null}
            onChange={event => setForm({ ...form, quiet_start: event.target.checked ? defaultQuietStart : null,
              quiet_end: event.target.checked ? defaultQuietEnd : null })} />{copy.quiet}</label>
          {form.quiet_start !== null && <div className="actions">
            {(["quiet_start", "quiet_end"] as const).map(key => {
              const fieldLabel = key === "quiet_start" ? copy.from : copy.to;
              return <div key={key} className="flow">
                <span>{fieldLabel}</span>
                <TimePicker label={`${copy.quiet} · ${fieldLabel}`} value={form[key] ?? ""}
                  fallback={key === "quiet_start" ? defaultQuietStart : defaultQuietEnd} disabled={busy} simple
                  onChange={next => setForm({ ...form, [key]: next })} />
              </div>;
            })}
          </div>}
        </fieldset>
        {available.map(action => {
          const label = action !== "enable" ? copy[action] : view.this_device ? copy.reconnect :
            view.enabled ? copy.transfer : copy.enable;
          return <label key={action} className="check"><input type="radio" name="action"
            checked={selected === action} onChange={() => setSelected(action)} />{label}</label>;
        })}
        {available.length > 0 && <button type="button" className="button" disabled={busy || !selected}
          onClick={() => selected && change(selected)}>{t.coach.continue}</button>}
      </> : !notice && !error && <p role="status">{t.loading}</p>}
    </section>;
  }

  const needsReconnect = Boolean(view?.this_device && missing);
  const heroState = !view ? "off" : needsReconnect ? "attention" : (view.status_state ?? "off");
  const badgeTone = heroState === "active" ? "active"
    : heroState === "attention" ? "danger"
    : heroState === "paused" || heroState === "other" ? "water" : undefined;
  const badgeLabel = heroState === "active" ? copy.stateActive
    : heroState === "attention" ? copy.stateReconnect
    : heroState === "paused" ? copy.statePaused
    : heroState === "other" ? copy.stateOtherDevice : copy.stateOff;

  const statusLine = view
    ? (view.paused_until
      ? `${copy.status.paused} ${formatReminderMoment(view.paused_until, locale, view.timezone)}`
      : copy.status[view.reason])
    : "";

  const dirty = Boolean(view && form && reminderFormChanged(view, form));
  const quietConflict = Boolean(view?.workout_in_quiet);
  const checkinQuietConflict = Boolean(view?.checkin_in_quiet);
  const primaryAction: ReminderAction | undefined = !view ? undefined
    : available.includes("enable") && (!view.this_device || needsReconnect) ? "enable"
    : available.includes("save") ? "save" : undefined;
  const primaryLabel = !primaryAction || !view ? ""
    : primaryAction === "save" ? copy.save
    : view.this_device ? copy.reconnect
    : view.enabled ? copy.transfer : copy.enable;

  const selectedDaysLabel = form && form.weekdays.length > 0
    ? [...new Set(form.weekdays)].sort((a, b) => a - b).map(day => copy.weekdaysShort[day]).join(" · ")
    : copy.days;

  const hasPauseControls = available.includes("resume") || available.includes("tomorrow") || available.includes("week");
  const hasDisableControls = available.includes("disable_device") || available.includes("disable_all");

  return <div className="fit-reminder-page" aria-busy={busy}>
    {confirmation}
    {error && <div className="flow">
      <Notice status="alert">{error}</Notice>
      {!view && <button type="button" className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
    </div>}
    {notice && <Notice>{notice}</Notice>}

    {view && form ? <>
      <section className="fit-reminder-hero" data-state={heroState} aria-labelledby="fit-reminder-hero-title">
        <div className="fit-reminder-hero-head">
          <div className="fit-reminder-hero-title">
            <span className="fit-reminder-hero-icon" aria-hidden="true"><NavIcon name="bell" /></span>
            <div className="fit-reminder-hero-copy">
              <h2 id="fit-reminder-hero-title">{copy.workout}</h2>
              <p role="status">{statusLine}</p>
            </div>
          </div>
          <span className="fit-reminder-badge" data-tone={badgeTone}>
            {badgeTone && <span className="fit-reminder-badge-dot" aria-hidden="true" />}
            <span>{badgeLabel}</span>
          </span>
        </div>

        <div className="fit-reminder-focal">
          <div className="fit-reminder-clock-summary">
            <span className="fit-reminder-clock-value">{form.preferred_time || "--:--"}</span>
            <span className="fit-reminder-clock-meta">{selectedDaysLabel}</span>
          </div>
          <dl className="fit-reminder-facts">
            {view.enabled && <div className="fit-reminder-fact">
              <dt>{copy.selected}</dt>
              <dd>{view.this_device ? copy.here : view.selected_device}</dd>
            </div>}
            {view.next_reminder && <div className="fit-reminder-fact">
              <dt>{copy.next}</dt>
              <dd>{formatReminderMoment(view.next_reminder.at, locale, view.timezone)}</dd>
            </div>}
            {view.next_checkin && <div className="fit-reminder-fact">
              <dt>{copy.checkinNext}</dt>
              <dd>{formatReminderMoment(view.next_checkin.at, locale, view.timezone)}</dd>
            </div>}
            {view.remaining > 0 && <div className="fit-reminder-fact">
              <dt>{copy.remaining}</dt>
              <dd>{view.remaining}</dd>
            </div>}
            {!view.enabled && !view.next_reminder && view.remaining === 0 && <div className="fit-reminder-fact">
              <dt>{copy.time}</dt>
              <dd>{view.timezone}</dd>
            </div>}
          </dl>
        </div>

        {problem && <Notice status={issue === "blocked" ? "alert" : "status"}>{problem}</Notice>}

        {(needsReconnect && !problem) || available.includes("resume") ? <div className="fit-reminder-hero-actions">
          {needsReconnect && !problem && <button type="button" className="button" disabled={busy}
            onClick={() => change("enable")}>{copy.reconnect}</button>}
          {available.includes("resume") && <button type="button" className="button" disabled={busy}
            onClick={() => change("resume")}><NavIcon name="play" /><span>{copy.resume}</span></button>}
        </div> : null}
      </section>

      <section className="fit-setting-group" aria-labelledby="fit-reminder-schedule-heading">
        <h2 id="fit-reminder-schedule-heading">{copy.scheduleSection}</h2>
        <div className="fit-setting-card">
          <fieldset className="fit-reminder-fieldset" disabled={busy}>
            <div className="fit-reminder-time-block">
              <div className="fit-reminder-field-head">
                <label htmlFor="fit-reminder-time">{copy.time}</label>
                <span className="fit-reminder-tz">{view.timezone}</span>
              </div>
              <div className="fit-reminder-time-row">
                <TimePicker id="fit-reminder-time" label={copy.time} value={form.preferred_time} disabled={busy}
                  onChange={preferred_time => setForm({ ...form, preferred_time })} />
                <div className="fit-time-presets" role="group" aria-label={copy.quickTimes}>
                  {reminderQuickTimes.map(preset => <button key={preset} type="button" className="fit-time-chip"
                    aria-pressed={form.preferred_time === preset}
                    onClick={() => setForm({ ...form, preferred_time: preset })}>{preset}</button>)}
                </div>
              </div>
            </div>

            <fieldset className="fit-reminder-days-fieldset">
              <legend>{copy.days}</legend>
              <div className="fit-weekday-grid">
                {copy.weekdays.map((name, day) => {
                  const checked = form.weekdays.includes(day);
                  return <label key={name} className="fit-weekday-pill">
                    <input className="fit-sr-only" type="checkbox" checked={checked} aria-label={name}
                      onChange={event => toggleWeekday(day, event.target.checked)} />
                    <span aria-hidden="true">{copy.weekdaysShort[day]}</span>
                    <span className="fit-weekday-mark" aria-hidden="true" />
                  </label>;
                })}
              </div>
            </fieldset>
          </fieldset>
        </div>
      </section>

      <section className="fit-setting-group" aria-labelledby="fit-reminder-checkin-heading">
        <h2 id="fit-reminder-checkin-heading">{copy.checkinSection}</h2>
        <div className="fit-setting-list">
          <div className="fit-setting-row">
            <label className="fit-switch-row">
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="water" /></span>
                <span className="fit-setting-copy">
                  <strong>{copy.checkinToggle}</strong>
                  <small>{copy.checkinHint}</small>
                </span>
              </span>
              <span className="fit-switch-control">
                <input type="checkbox" role="switch" checked={form.daily_checkin ?? defaultCheckin} disabled={busy}
                  onChange={event => setForm({ ...form, daily_checkin: event.target.checked })} />
              </span>
            </label>
          </div>

          {(form.daily_checkin ?? defaultCheckin) && <div className="fit-checkin-detail">
            <div className="fit-reminder-time-block">
              <div className="fit-reminder-field-head">
                <label htmlFor="fit-checkin-time">{copy.checkinTime}</label>
                <span className="fit-reminder-tz">{view.timezone}</span>
              </div>
              <div className="fit-reminder-time-row">
                <TimePicker id="fit-checkin-time" label={copy.checkinTime}
                  value={form.daily_checkin_time ?? defaultCheckinTime} fallback={defaultCheckinTime} disabled={busy}
                  onChange={daily_checkin_time => setForm({ ...form, daily_checkin_time })} />
                <div className="fit-time-presets" role="group" aria-label={copy.checkinQuickTimes}>
                  {checkinQuickTimes.map(preset => <button key={preset} type="button" className="fit-time-chip"
                    aria-pressed={(form.daily_checkin_time ?? defaultCheckinTime) === preset}
                    onClick={() => setForm({ ...form, daily_checkin_time: preset })}>{preset}</button>)}
                </div>
              </div>
            </div>
            <div className="fit-checkin-preview">
              <span className="fit-checkin-preview-label">{copy.checkinPreviewLabel}</span>
              <p>“{copy.checkinPreviewBody}”</p>
            </div>
            {checkinQuietConflict && <Notice status="alert">{copy.checkinQuietOverlap}</Notice>}
          </div>}
        </div>
      </section>

      <section className="fit-setting-group" aria-labelledby="fit-reminder-options-heading">
        <h2 id="fit-reminder-options-heading">{copy.optionsSection}</h2>
        <div className="fit-setting-list">
          <div className="fit-setting-row">
            <label className="fit-switch-row">
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="today" /></span>
                <span className="fit-setting-copy">
                  <strong>{copy.stories}</strong>
                  <small>{copy.storyHint}</small>
                </span>
              </span>
              <span className="fit-switch-control">
                <input type="checkbox" role="switch" checked={form.stories} disabled={busy}
                  onChange={event => setForm({ ...form, stories: event.target.checked })} />
              </span>
            </label>
          </div>

          <div className="fit-setting-row">
            <label className="fit-switch-row">
              <span className="fit-setting-lead">
                <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="moon" /></span>
                <span className="fit-setting-copy">
                  <strong>{copy.quiet}</strong>
                  <small>{copy.quietHint}</small>
                </span>
              </span>
              <span className="fit-switch-control">
                <input type="checkbox" role="switch" checked={form.quiet_start !== null} disabled={busy}
                  onChange={event => setForm({ ...form,
                    quiet_start: event.target.checked ? defaultQuietStart : null,
                    quiet_end: event.target.checked ? defaultQuietEnd : null })} />
              </span>
            </label>
          </div>

          {form.quiet_start !== null && <div className="fit-quiet-range">
            <div className="fit-quiet-grid">
              {(["quiet_start", "quiet_end"] as const).map(key => {
                const fieldLabel = key === "quiet_start" ? copy.from : copy.to;
                const fieldId = `fit-reminder-${key}`;
                return <div key={key} className="fit-quiet-field">
                  <label htmlFor={fieldId}>{fieldLabel}</label>
                  <TimePicker id={fieldId} label={`${copy.quiet} · ${fieldLabel}`} value={form[key] ?? ""}
                    fallback={key === "quiet_start" ? defaultQuietStart : defaultQuietEnd} disabled={busy} compact
                    onChange={next => setForm({ ...form, [key]: next })} />
                </div>;
              })}
            </div>
            {quietConflict && <Notice status="alert">{copy.quietOverlap}</Notice>}
          </div>}
        </div>
      </section>

      {primaryAction && <div className="fit-reminder-savebar">
        <p className="fit-reminder-savebar-note" data-dirty={dirty || undefined}>
          {dirty ? copy.unsaved : copy.hint}
        </p>
        <button type="button" className="button fit-reminder-submit" disabled={busy}
          onClick={() => change(primaryAction)}>{primaryLabel}</button>
      </div>}

      {(hasPauseControls || hasDisableControls) && <section className="fit-setting-group" aria-labelledby="fit-reminder-controls-heading">
        <h2 id="fit-reminder-controls-heading">{copy.controlsSection}</h2>
        {(available.includes("tomorrow") || available.includes("week")) && <div className="fit-reminder-pause-grid">
          {available.includes("tomorrow") && <button type="button" className="fit-pause-btn" disabled={busy}
            onClick={() => change("tomorrow")}>
            <NavIcon name="pause" /><span>{copy.tomorrow}</span>
          </button>}
          {available.includes("week") && <button type="button" className="fit-pause-btn" disabled={busy}
            onClick={() => change("week")}>
            <NavIcon name="calendar" /><span>{copy.week}</span>
          </button>}
        </div>}
        {hasDisableControls && <div className="fit-setting-list">
          {available.includes("disable_device") && <SettingAction icon="close" label={copy.disable_device} danger
            disabled={busy} onClick={() => change("disable_device")} />}
          {available.includes("disable_all") && <SettingAction icon="trash" label={copy.disable_all} danger
            disabled={busy} onClick={() => change("disable_all")} />}
        </div>}
      </section>}
    </> : !notice && !error && <section className="fit-reminder-loading" role="status" aria-live="polite">
      <p>{t.loading}</p>
      <div className="fit-reminder-loading-bar" aria-hidden="true" />
      <div className="fit-reminder-loading-bar" data-short="" aria-hidden="true" />
    </section>}
  </div>;
}
