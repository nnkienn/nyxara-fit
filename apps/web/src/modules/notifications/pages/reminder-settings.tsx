"use client";

import { useEffect, useState } from "react";
import { apiData, reminderActions, reminderForm, reminderSummary, validReminder,
  type ReminderAction, type ReminderForm, type ReminderView } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { browserSubscription, clearBrowserPush, detectPushSupport, enableBrowserPush, flushPendingDisable } from "../services/browser-push";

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
      setAttempt(n => n + 1);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  const problem = !view?.public_key ? copy.unavailable : issue && copy[issue];
  const actions = view ? reminderActions(view) : [];
  if (missing && view?.this_device) actions.unshift("enable");
  const available = actions.filter(item => item !== "enable" || !problem);
  return <section className="panel setup-card flow">
    {simple && <h1>{copy.title}</h1>}
    {confirmation}
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {error && <button className="secondary" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
    {view && form ? <>
      <h2>{copy.workout}</h2>
      <p>{copy.hint}</p>
      <p role="status" style={{ whiteSpace: "pre-line" }}>{reminderSummary(view, locale, copy)}</p>
      {problem && <Notice>{problem}</Notice>}
      <fieldset className="flow" disabled={busy}>
        <legend>{copy.time} · {view.timezone}</legend>
        <input aria-label={copy.time} type="time" value={form.preferred_time}
          onChange={event => setForm({ ...form, preferred_time: event.target.value })} />
        <fieldset className="flow">
          <legend>{copy.days}</legend>
          <div className="actions">
            {copy.weekdays.map((name, day) => <label key={name} className="check">
              <input type="checkbox" checked={form.weekdays.includes(day)}
                onChange={event => setForm({ ...form, weekdays: event.target.checked ?
                  [...form.weekdays, day] : form.weekdays.filter(value => value !== day) })} />{name}
            </label>)}
          </div>
        </fieldset>
        <label className="check"><input type="checkbox" checked={form.stories}
          onChange={event => setForm({ ...form, stories: event.target.checked })} />{copy.stories}</label>
        <p className="muted">{copy.storyHint}</p>
        <label className="check"><input type="checkbox" checked={form.quiet_start !== null}
          onChange={event => setForm({ ...form, quiet_start: event.target.checked ? "22:00" : null,
            quiet_end: event.target.checked ? "07:00" : null })} />{copy.quiet}</label>
        {form.quiet_start !== null && <div className="actions">
          {(["quiet_start", "quiet_end"] as const).map(key => <label key={key} className="flow">
            {key === "quiet_start" ? copy.from : copy.to}
            <input type="time" value={form[key] ?? ""} onChange={event => setForm({ ...form, [key]: event.target.value })} />
          </label>)}
        </div>}
      </fieldset>
      {available.map((action, index) => {
        const label = action !== "enable" ? copy[action] : view.this_device ? copy.reconnect :
          view.enabled ? copy.transfer : copy.enable;
        return simple ? <label key={action} className="check"><input type="radio" name="action"
          checked={selected === action} onChange={() => setSelected(action)} />{label}</label> :
          <button key={action} disabled={busy} className={index === 0 ? "button" : "secondary"}
            onClick={() => change(action)}>{label}</button>;
      })}
      {simple && available.length > 0 && <button className="button" disabled={busy || !selected}
        onClick={() => selected && change(selected)}>{t.coach.continue}</button>}
    </> : !notice && !error && <p role="status">{t.loading}</p>}
  </section>;
}
