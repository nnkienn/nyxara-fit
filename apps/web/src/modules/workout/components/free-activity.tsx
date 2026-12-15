import { activityHistory } from "../../../../../../packages/shared/src/copy/workout";
import { useEffect, useRef, useState } from "react";
import { apiData, simpleActivity, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { ProgressRing } from "@/modules/journal/components/nutrition-summary";
import "../activity-sheet.css";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: hiển thị số phút và năng lượng ở đúng ngày của hồ sơ
export function FreeActivity({ onChange, today, report, simple = false, back }: {
  onChange?: () => void;
  report?: components["schemas"]["ActivityReport"];
  today?: string;
} & ({ simple: true; back: () => void } | { simple?: false; back?: never })) {
  const { t, easy, locale } = useFitCopy();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const [entries, setEntries] = useState<Activity[]>();
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(simple);
  const [summary, setSummary] = useState<components["schemas"]["ActivityDay"]>();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const daily = !!today;
  const [kind, setKind] = useState<Activity["kind"]>("walking");
  const [intensity, setIntensity] = useState<Activity["intensity"]>(null);
  const [minutes, setMinutes] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { requestConfirmation, confirmation } = useConfirmation();
  const { kinds, levels, body } = simpleActivity(t, kind, minutes, intensity, name);
  const [timerKey, setTimerKey] = useState("");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [timed, setTimed] = useState(false);
  // nnkienn: làm mới tổng sau khi ghi hoặc xóa, không chặn mở biểu mẫu
  useEffect(() => {
    if (!daily && !report?.current.totals.activity_minutes) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError("");
    setSummary(undefined);
    setEntries(undefined);
    const request = report ? browserApi.GET("/activity-logs", {
      params: { query: { day: report.current.start_day, through: report.current.through_day } }, signal,
    }).then(apiData).then(items => { if (!signal.aborted) setEntries(items); })
      : browserApi.GET("/activity-logs/today", { signal }).then(apiData).then(result => {
        if (!signal.aborted) setSummary(result);
      });
    void request.catch((failure: unknown) => {
      if (!signal.aborted) setLoadError(errorText(failure, t.error, t.offline));
    });
    return () => controller.abort();
  }, [attempt, daily, today, report, t]);
  const logs = daily ? summary?.entries : entries;
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  const elapsed = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

  useEffect(() => {
    if (!open) return;
    let active = true;
    // nnkienn: khôi phục mốc giờ riêng của hồ sơ khi mở lại biểu mẫu
    async function restore() {
      try {
        const { id } = apiData(await browserApi.GET("/profiles/me"));
        const key = `fit-activity:${id}:started_at`;
        const value = Number(localStorage.getItem(key));
        if (active) {
          setTimerKey(key);
          setStarted(Number.isFinite(value) && value > 0 ? value : 0);
          setNow(Date.now());
        }
      } catch {
        if (active) setError(copy.timerError);
      }
    }
    void restore();
    return () => { active = false; setTimerKey(""); setStarted(0); };
  }, [open, copy.timerError]);

  useEffect(() => {
    if (!open || !started) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open, started]);

  // nnkienn: tính từ giờ thực để tính cả thời gian tắt màn hình
  function toggleTimer() {
    if (!timerKey || busy) return;
    const time = Date.now();
    setBusy(true);
    setError("");
    try {
      if (started) {
        localStorage.removeItem(timerKey);
        setMinutes(String(Math.max(1, Math.round((time - started) / 60000))));
        setStarted(0);
        setTimed(true);
      } else {
        localStorage.setItem(timerKey, String(time));
        setNow(time);
        setStarted(time);
        setTimed(false);
      }
    } catch {
      setError(copy.timerError);
    } finally {
      setBusy(false);
    }
  }

  const optional = kind === "pickleball" || kind === "other";

  // nnkienn: mở danh sách hôm nay hoặc cập nhật sau khi máy chủ xác nhận
  async function update(action: "open" | "save" | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        if (!daily) {
          setEntries(apiData(await browserApi.GET("/activity-logs")));
        }
        sheet.current?.showModal();
        setOpen(true);
        return;
      }
      if (action === "save") {
        if (!body || started) return;
        const description = `${body.name ?? copy.kinds[kind]} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`;
        if (simple && !await requestConfirmation(easy.freeActivity.confirm, copy.save, false, { description })) return;
        const saved = apiData(await browserApi.POST("/activity-logs", { body }));
        if (!daily && !simple) setEntries([saved, ...(entries ?? [])]);
        if (!simple) sheet.current?.close();
        setMinutes("");
        setName("");
        setTimed(false);
        setIntensity(null);
      } else {
        apiData(await browserApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        if (!daily) setEntries(entries?.filter(item => item.id !== action.id));
      }
      if (daily) setAttempt(n => n + 1);
      onChange?.();
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: xác nhận đúng lần ghi trước khi xóa
  async function remove(entry: Activity) {
    const description = `${entry.name ?? copy.kinds[entry.kind]} · ${copy.minutes.replace("{count}", number.format(entry.minutes))}`;
    if (await requestConfirmation(copy.confirm, t.journal.remove, true, { description })) {
      await update(entry);
    }
  }

  if (report) {
    const days = activityHistory(report, entries, t, locale);
    return <section className="panel fit-activity-history" aria-busy={busy}>
      <h2><NavIcon name="history" />{copy.history}</h2>
      {!days.length && <p className="muted">{copy.noRecent}</p>}
      {error && <Notice status="alert">{error}</Notice>}
      {loadError && <><Notice status="alert">{loadError}</Notice>
        <button className="text-button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></>}
      {days.map(({ day, date, workout, minutes, activities }) => <section key={day}>
        <h3><time dateTime={day}>{date}</time></h3>
        {workout && <div className="fit-history-row"><NavIcon name="workout" />
          <strong>{workout[0]}</strong><b>{workout[1]}</b></div>}
        {minutes && <div className="fit-history-row" data-extra><NavIcon name="history" />
          <strong>{t.workout.weekOther}</strong><b>{minutes}</b></div>}
        {minutes && !activities && !loadError && <p role="status">{t.loading}</p>}
        {activities?.map(({ entry, name, duration, detail }) => <div className="fit-history-entry" key={entry.id}>
          <div><p>{name} · {duration}</p>{detail && <small>{detail}</small>}</div>
          <button className="icon-button" disabled={busy} aria-label={t.journal.remove + " " + name + ", " + duration + ", " + date}
            onClick={() => void remove(entry)}><NavIcon name="trash" /></button>
        </div>)}
      </section>)}
      {confirmation}
    </section>;
  }

  // nnkienn: tách vùng cuộn khỏi nút lưu của bảng ghi vận động
  const form = <form className={simple ? "flow" : "fit-activity-form"} onSubmit={event => {
    event.preventDefault();
    void update("save");
  }}>
    <div className={simple ? "flow" : "fit-activity-fields"}>
      <fieldset className="flow" disabled={busy}>
        <legend>{simple ? copy.kind : copy.activityType}</legend>
        <div className={simple ? "flow" : "fit-activity-options"}>
          {kinds.map(value => <label key={value} className="check">
            <input type="radio" name="kind" checked={kind === value}
              onChange={() => { setKind(value); setIntensity(null); }} />{copy.kinds[value]}
          </label>)}
        </div>
      </fieldset>
      {kind === "other" && <label>{copy.name}<input required maxLength={60} value={name}
        onChange={event => setName(event.target.value)} disabled={busy} /></label>}
      <div className={simple ? "flow" : "fit-activity-duration"}>
        <label>{copy.duration}<input name="minutes" type="number" inputMode="numeric" min={1} max={600}
          required value={minutes} onChange={event => { setMinutes(event.target.value); setTimed(false); }} disabled={busy || !!started} /></label>
        {(!minutes || !!started) && <button type="button" className="secondary" disabled={busy || !timerKey}
          onClick={toggleTimer}>{!simple && <NavIcon name="history" />}{started ? elapsed + " · " + copy.stopTimer : copy.startTimer}</button>}
      </div>
      {timed && <p className={simple ? undefined : "muted"}>{copy.checkTime}</p>}
      <fieldset className="flow" disabled={busy}>
        <legend>{copy.intensity}{optional && ` (${copy.optional})`}</legend>
        <div className={simple ? "flow" : "fit-activity-options fit-activity-levels"}>
          {levels.map(level => <label key={level ?? "none"} className="check">
            <input type="radio" name="intensity" checked={intensity === level} onChange={() => setIntensity(level)} />
            {level ? simple ? copy.levels[level] : copy.shortLevels[level] : copy.clear}
          </label>)}
        </div>
        {!simple && intensity && <p className="muted">{copy.levels[intensity]}</p>}
      </fieldset>
      {open && !simple && !optional && <details className="fit-activity-help">
        <summary>{copy.aboutEstimate}</summary>
        <p>{copy.reference[kind]} {copy.cap}</p>
      </details>}
    </div>
    <div className={simple ? "flow" : "fit-activity-footer"}>
      {error && <Notice status="alert">{error}</Notice>}
      {(!simple || (!!minutes && !started)) && <button className="button" disabled={!body || busy || !!started}>{copy.save}</button>}
      {simple && <button type="button" className="secondary" disabled={busy} onClick={back}>{easy.back}</button>}
    </div>
  </form>;

  return <section className={daily ? "panel fit-activity-journal" : "flow"} aria-busy={busy}>
    {daily && <>
      <h2>{copy.today}</h2>
      {loadError ? <><Notice status="alert">{loadError}</Notice>
        <button className="text-button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></>
        : summary ? <div aria-live="polite">
          <div className="fit-activity-stats">
            <div className="fit-activity-ring">
              <ProgressRing fraction={summary.progress} />
              <strong>{number.format(summary.minutes)}</strong> {copy.minuteUnit}
            </div>
            <div>
              <p className="fit-activity-energy"><NavIcon name="flame" />{copy.energy}</p>
              <p><strong>{summary.estimated_kcal == null ? "—" : number.format(summary.estimated_kcal)}</strong> {t.plan.calorieUnit}</p>
              <p className="muted">{summary.progress === 1 ? copy.active : copy.goal.replace("{count}", number.format(summary.goal_minutes))}</p>
            </div>
          </div>
          {summary.partial && <p className="muted">{copy.partial}</p>}
        </div> : <p role="status">{t.loading}</p>}
    </>}
    {!simple && <button type="button" className="secondary" disabled={busy}
      aria-haspopup="dialog"
      onClick={() => void update("open")}>
      <NavIcon name="plus" />{copy.open}
    </button>}
    {error && !open && <Notice status="alert">{error}</Notice>}
    {simple ? form : <dialog ref={sheet} className="fit-activity-sheet" aria-label={copy.open}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClick={event => { if (!busy && event.target === event.currentTarget) event.currentTarget.close(); }}
      onClose={() => { setOpen(false); setError(""); }}>
      <header>
        <h2>{copy.open}</h2>
        <button type="button" className="icon-button" aria-label={t.journal.cancel}
          disabled={busy} onClick={() => sheet.current?.close()}><NavIcon name="close" /></button>
      </header>
      {form}
    </dialog>}
    {logs && logs.length > 0 && <>
      {!daily && <h2>{copy.today}</h2>}
      <div className="flow" aria-live="polite">
        {logs.map(entry => <div className="actions" key={entry.id}>
          <div style={{ flex: 1, overflowWrap: "anywhere" }}>
            <strong>{entry.name ?? copy.kinds[entry.kind]} · {copy.minutes.replace("{count}", number.format(entry.minutes))}</strong>
            {entry.estimated_kcal != null && <p className="muted">{copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}</p>}
          </div>
          <button type="button" className="danger-button" disabled={busy} onClick={() => void remove(entry)}>{t.journal.remove}</button>
        </div>)}
      </div>
    </>}
    {confirmation}
  </section>;
}
