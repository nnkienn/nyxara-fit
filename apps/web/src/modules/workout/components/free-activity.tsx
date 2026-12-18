import { useEffect, useId, useRef, useState } from "react";
import {
  activityHistory, activityKindIcons, activityLevelHint, apiData, simpleActivity, type components,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { ProgressRing } from "@/modules/journal/components/nutrition-summary";
import { loadActivityReport } from "@/modules/journal/use-activity-report";
import "../activity-sheet.css";

type Activity = components["schemas"]["ActivityEntry"];
type ActivityOptions = components["schemas"]["ActivityOptions"];
type ActivityReport = components["schemas"]["ActivityReport"];

// nnkienn: hiển thị số phút, lựa chọn vận động từ backend và lịch sử ghép sẵn từ báo cáo
export function FreeActivity({ onChange, today, report, profileId, simple = false, back }: {
  onChange?: () => void;
  report?: ActivityReport;
  profileId?: string;
  today?: string;
} & ({ simple: true; back: () => void } | { simple?: false; back?: never })) {
  const { t, easy, locale } = useFitCopy();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const fieldId = useId();
  const [entries, setEntries] = useState<Activity[]>();
  const [reportWithActivities, setReportWithActivities] = useState<ActivityReport>();
  const [fetchedOptions, setFetchedOptions] = useState<ActivityOptions>();
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(simple);
  const [showAllDays, setShowAllDays] = useState(false);
  const [expandedHistoryDays, setExpandedHistoryDays] = useState<Record<string, boolean>>({});
  const [showAllLogs, setShowAllLogs] = useState(false);
  const previewLimit = 3;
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
  const options: ActivityOptions = summary?.options ?? fetchedOptions ?? {};
  const intensities = options.intensities ?? [];
  const minutePresets = options.minute_presets ?? [];
  const minMinutes = options.min_minutes ?? 1;
  const maxMinutes = options.max_minutes ?? 600;
  const maxNameLength = options.max_name_length ?? 60;
  const { kinds, optional, requiresName, levels, body } = simpleActivity(options, kind, minutes, intensity, name);
  const [timerKey, setTimerKey] = useState("");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [timed, setTimed] = useState(false);

  // nnkienn: tải tùy chọn vận động từ backend khi chưa có summary.options
  useEffect(() => {
    if ((!open && !simple) || summary?.options || fetchedOptions) return;
    const controller = new AbortController();
    void browserApi.GET("/activity-logs/options", { signal: controller.signal })
      .then(apiData).then(result => { if (!controller.signal.aborted) setFetchedOptions(result); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [fetchedOptions, open, simple, summary?.options]);

  // nnkienn: làm mới tổng ngày hoặc báo cáo kèm danh sách vận động từ backend, không ghép thủ công
  useEffect(() => {
    if (!daily && !report?.current.totals.activity_minutes) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError("");
    if (report) {
      setReportWithActivities(undefined);
      if (!profileId) return () => controller.abort();
      void loadActivityReport(profileId, report.period, report.current.through_day, signal, true)
        .then(result => { if (!signal.aborted) setReportWithActivities(result); })
        .catch((failure: unknown) => {
          if (!signal.aborted) setLoadError(errorText(failure, t.error, t.offline));
        });
    } else {
      setSummary(undefined);
      void browserApi.GET("/activity-logs/today", { signal }).then(apiData).then(result => {
        if (!signal.aborted) setSummary(result);
      }).catch((failure: unknown) => {
        if (!signal.aborted) setLoadError(errorText(failure, t.error, t.offline));
      });
    }
    return () => controller.abort();
  }, [attempt, daily, profileId, today, report, t]);
  const logs = daily ? summary?.entries : entries;
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  const elapsed = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

  // nnkienn: mở sau khi nút đóng hết bận để trình duyệt đặt và trả tiêu điểm
  useEffect(() => {
    if (open) sheet.current?.showModal();
  }, [open]);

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

  // nnkienn: mở danh sách hôm nay hoặc cập nhật sau khi máy chủ xác nhận
  async function update(action: "open" | "save" | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        if (!daily && !report) {
          setEntries(apiData(await browserApi.GET("/activity-logs")));
        }
        setOpen(true);
        return;
      }
      if (action === "save") {
        if (!body || started) return;
        const description = `${body.name ?? copy.kinds[kind]} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`;
        if (simple && !await requestConfirmation(easy.freeActivity.confirm, copy.save, false, { description })) return;
        const saved = apiData(await browserApi.POST("/activity-logs", { body }));
        if (!daily && !simple && !report) setEntries([saved, ...(entries ?? [])]);
        if (!simple) sheet.current?.close();
        setMinutes("");
        setName("");
        setTimed(false);
        setIntensity(null);
      } else {
        apiData(await browserApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        if (!daily) setEntries(entries?.filter(item => item.id !== action.id));
      }
      if (daily || report) setAttempt(n => n + 1);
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

  // nnkienn: giữ nguyên luồng Đơn giản theo quy định cỡ chữ và tối đa 2 nút
  const simpleForm = <form className="flow" onSubmit={event => {
    event.preventDefault();
    void update("save");
  }}>
    <div className="flow">
      <fieldset className="flow" disabled={busy}>
        <legend>{copy.kind}</legend>
        <div className="flow">
          {kinds.map(value => <label key={value} className="check">
            <input type="radio" name="kind" checked={kind === value}
              onChange={() => { setKind(value); setIntensity(null); }} />{copy.kinds[value]}
          </label>)}
        </div>
      </fieldset>
      {requiresName && <label>{copy.name}<input required maxLength={maxNameLength} value={name}
        onChange={event => setName(event.target.value)} disabled={busy} /></label>}
      <div className="flow">
        <label>{copy.duration}<input name="minutes" type="number" inputMode="numeric" min={minMinutes} max={maxMinutes}
          required value={minutes} onChange={event => { setMinutes(event.target.value); setTimed(false); }} disabled={busy || !!started} /></label>
        {(!minutes || !!started) && <button type="button" className="secondary" disabled={busy || !timerKey}
          onClick={toggleTimer}>{started ? elapsed + " · " + copy.stopTimer : copy.startTimer}</button>}
      </div>
      {timed && <p>{copy.checkTime}</p>}
      <fieldset className="flow" disabled={busy}>
        <legend>{copy.intensity}{optional && ` (${copy.optional})`}</legend>
        <div className="flow">
          {levels.map(level => <label key={level ?? "none"} className="check">
            <input type="radio" name="intensity" checked={intensity === level} onChange={() => setIntensity(level)} />
            {level ? copy.levels[level] : copy.clear}
          </label>)}
        </div>
      </fieldset>
    </div>
    <div className="flow">
      {error && <Notice status="alert">{error}</Notice>}
      {!!minutes && !started && <button className="button" disabled={!body || busy || !!started}>{copy.save}</button>}
      <button type="button" className="secondary" disabled={busy} onClick={back}>{easy.back}</button>
    </div>
  </form>;

  const minutesId = `${fieldId}-minutes`;
  const otherNameId = `${fieldId}-name`;
  const intensityLabelId = `${fieldId}-intensity`;
  const saveLabel = body && !started
    ? `${copy.save} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`
    : copy.save;

  // nnkienn: tách vùng cuộn khỏi nút lưu của bảng ghi vận động chuẩn
  const standardForm = <form className="fit-activity-form" onSubmit={event => {
    event.preventDefault();
    void update("save");
  }}>
    <div className="fit-activity-fields">
      <fieldset className="fit-activity-section" disabled={busy}>
        <legend className="fit-activity-label">{copy.activityType}</legend>
        <div className="fit-activity-kinds">
          {kinds.map(value => <label key={value} className="fit-activity-kind">
            <input type="radio" name="kind" checked={kind === value}
              onChange={() => { setKind(value); setIntensity(null); }} />
            <span className="fit-activity-kind-icon" aria-hidden="true">
              <NavIcon name={activityKindIcons[value]} />
            </span>
            <span className="fit-activity-kind-name">{copy.kinds[value]}</span>
          </label>)}
        </div>
      </fieldset>
      {requiresName && <div className="fit-activity-section">
        <label className="fit-activity-label" htmlFor={otherNameId}>{copy.name}</label>
        <input id={otherNameId} className="fit-activity-text-input" required maxLength={maxNameLength} value={name}
          onChange={event => setName(event.target.value)} disabled={busy} />
      </div>}
      <div className="fit-activity-section">
        <label className="fit-activity-label" htmlFor={minutesId}>{copy.duration}</label>
        <div className="fit-activity-time-card">
          {started ? <div className="fit-activity-timer-live">
            <div className="fit-activity-timer-readout">
              <span className="fit-activity-timer-icon" aria-hidden="true"><NavIcon name="history" /></span>
              <strong>{elapsed}</strong>
            </div>
            <button type="button" className="button fit-activity-timer-stop" disabled={busy || !timerKey}
              onClick={toggleTimer}>{copy.stopTimer}</button>
          </div> : <>
            <div className="fit-activity-time-row">
              <div className="fit-activity-minutes-wrap">
                <input id={minutesId} name="minutes" type="number" inputMode="numeric" min={minMinutes} max={maxMinutes}
                  required value={minutes}
                  onChange={event => { setMinutes(event.target.value); setTimed(false); }} disabled={busy} />
                <span aria-hidden="true">{copy.minuteUnit}</span>
              </div>
              <button type="button" className="secondary fit-activity-timer-btn" disabled={busy || !timerKey}
                onClick={toggleTimer}><NavIcon name="history" /><span>{copy.startTimer}</span></button>
            </div>
            <div className="fit-activity-presets">
              {minutePresets.map(preset => {
                const active = minutes === String(preset);
                return <button key={preset} type="button" className="fit-activity-preset"
                  aria-pressed={active} disabled={busy}
                  onClick={() => { setMinutes(String(preset)); setTimed(false); }}>
                  {number.format(preset)} {copy.minuteUnit}
                </button>;
              })}
            </div>
          </>}
        </div>
        {timed && <p className="fit-activity-note">{copy.checkTime}</p>}
      </div>
      <div className="fit-activity-section">
        <div className="fit-activity-section-head">
          <span id={intensityLabelId} className="fit-activity-label">
            {copy.intensity}
            {optional && <span className="fit-activity-opt">{copy.optional}</span>}
          </span>
          {optional && intensity && <button type="button" className="text-button fit-activity-clear"
            disabled={busy} onClick={() => setIntensity(null)}>{copy.clear}</button>}
        </div>
        <div className="fit-activity-levels" role={optional ? "group" : "radiogroup"} aria-labelledby={intensityLabelId}>
          {intensities.map((level, index) => {
            const selected = intensity === level;
            const bars = index + 1;
            return <button key={level} type="button" className="fit-activity-level"
              data-level={level} data-selected={selected || undefined}
              role={optional ? undefined : "radio"}
              aria-checked={optional ? undefined : selected}
              aria-pressed={optional ? selected : undefined}
              disabled={busy}
              onClick={() => setIntensity(optional && selected ? null : level)}
              onKeyDown={event => {
                if (optional || !intensities.length) return;
                if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                  event.preventDefault();
                  const next = intensities[(index + 1) % intensities.length];
                  setIntensity(next);
                  (event.currentTarget.parentElement?.children[(index + 1) % intensities.length] as HTMLElement | undefined)?.focus();
                } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                  event.preventDefault();
                  const prevIndex = (index - 1 + intensities.length) % intensities.length;
                  setIntensity(intensities[prevIndex]);
                  (event.currentTarget.parentElement?.children[prevIndex] as HTMLElement | undefined)?.focus();
                }
              }}>
              <span className="fit-activity-meter" aria-hidden="true">
                {[0, 1, 2].map(bar => <i key={bar} data-lit={bar < bars || undefined} />)}
              </span>
              <span className="fit-activity-level-copy">
                <strong>{copy.shortLevels[level]}</strong>
                <small>{activityLevelHint(t, level, kind)}</small>
              </span>
              <span className="fit-activity-check" aria-hidden="true">
                {selected && <NavIcon name="check" />}
              </span>
            </button>;
          })}
        </div>
      </div>
      {open && <div className="fit-activity-help">
        <NavIcon name="flame" />
        <p><strong>{copy.aboutEstimate}:</strong> {copy.reference[kind]} {copy.cap}</p>
      </div>}
    </div>
    <div className="fit-activity-footer">
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={!body || busy || !!started}>{saveLabel}</button>
    </div>
  </form>;

  const activityDialog = !simple ? <dialog ref={sheet} className="fit-activity-sheet" aria-label={copy.open}
    onCancel={event => { if (busy) event.preventDefault(); }}
    onClick={event => { if (!busy && event.target === event.currentTarget) event.currentTarget.close(); }}
    onClose={() => { setOpen(false); setError(""); }}>
    <header>
      <div className="fit-activity-heading">
        <span className="fit-activity-badge" aria-hidden="true">
          <NavIcon name={activityKindIcons[kind]} />
        </span>
        <h2>{copy.open}</h2>
      </div>
      <button type="button" className="icon-button" aria-label={t.journal.cancel}
        disabled={busy} onClick={() => sheet.current?.close()}><NavIcon name="close" /></button>
    </header>
    {standardForm}
  </dialog> : null;

  if (report) {
    const loadingActivities = Boolean(report.current.totals.activity_minutes && profileId && !reportWithActivities && !loadError);
    const days = activityHistory(reportWithActivities ?? report, t, locale);
    const hiddenDays = Math.max(0, days.length - previewLimit);
    const visibleDays = showAllDays || hiddenDays === 0 ? days : days.slice(0, previewLimit);
    return <section className="panel fit-activity-history" aria-busy={busy}>
      <header className="fit-activity-history-head">
        <h2><NavIcon name="history" />{copy.history}</h2>
        <button type="button" className="secondary fit-history-add" disabled={busy} aria-haspopup="dialog"
          onClick={() => void update("open")}><NavIcon name="plus" />{copy.open}</button>
      </header>
      {!days.length && !loadError && <div className="fit-activity-history-empty">
        <p className="muted">{copy.noRecent}</p>
      </div>}
      {error && !open && <Notice status="alert">{error}</Notice>}
      {loadError && <><Notice status="alert">{loadError}</Notice>
        <button type="button" className="text-button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></>}
      {visibleDays.map(({ day, date, workout, minutes, activities }) => {
        const dayExpanded = !!expandedHistoryDays[day];
        const hiddenEntries = Math.max(0, activities.length - previewLimit);
        const visibleActivities = dayExpanded || hiddenEntries === 0 ? activities : activities.slice(0, previewLimit);
        return <section key={day}>
          <h3><time dateTime={day}>{date}</time></h3>
          {workout && <div className="fit-history-row"><NavIcon name="workout" />
            <strong>{workout[0]}</strong><b>{workout[1]}</b></div>}
          {minutes && <div className="fit-history-row" data-extra><NavIcon name="history" />
            <strong>{t.workout.weekOther}</strong><b>{minutes}</b></div>}
          {minutes && loadingActivities && <p role="status">{t.loading}</p>}
          {visibleActivities.map(({ entry, name, duration, detail }) => <div className="fit-history-entry" key={entry.id}>
            <div><p>{name} · {duration}</p>{detail && <small>{detail}</small>}</div>
            <button type="button" className="icon-button" disabled={busy} aria-label={t.journal.remove + " " + name + ", " + duration + ", " + date}
              onClick={() => void remove(entry)}><NavIcon name="trash" /></button>
          </div>)}
          {hiddenEntries > 0 && <button type="button" className="fit-list-toggle" aria-expanded={dayExpanded}
            onClick={() => setExpandedHistoryDays(prev => ({ ...prev, [day]: !prev[day] }))}>
            <span>{dayExpanded ? t.journal.showLess : t.journal.moreActivities.replace("{count}", number.format(hiddenEntries))}</span>
            <NavIcon name="chevronDown" />
          </button>}
        </section>;
      })}
      {hiddenDays > 0 && <button type="button" className="fit-list-toggle" aria-expanded={showAllDays}
        onClick={() => setShowAllDays(value => !value)}>
        <span>{showAllDays ? t.journal.showLess : t.journal.moreDays.replace("{count}", number.format(hiddenDays))}</span>
        <NavIcon name="chevronDown" />
      </button>}
      {activityDialog}
      {confirmation}
    </section>;
  }

  return <section className={daily ? "panel fit-activity-journal" : "flow"} aria-busy={busy}>
    {daily && <>
      <header className="fit-activity-card-head">
        <span className="fit-activity-card-badge" aria-hidden="true"><NavIcon name="activityRunning" /></span>
        <div>
          <h2>{copy.today}</h2>
          {summary && <p className="fit-activity-goal-line" data-done={summary.goal_reached || undefined}>
            {summary.goal_reached && <NavIcon name="check" />}
            <span>{summary.goal_reached ? copy.active : copy.goal.replace("{count}", number.format(summary.goal_minutes))}</span>
          </p>}
        </div>
      </header>
      {loadError ? <><Notice status="alert">{loadError}</Notice>
        <button type="button" className="text-button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></>
        : summary ? <div className="fit-activity-overview" aria-live="polite">
          <div className="fit-activity-stats">
            <div className="fit-activity-ring">
              <ProgressRing fraction={summary.progress} />
              <strong>{number.format(summary.minutes)}</strong>
              <small>{copy.minuteUnit}</small>
            </div>
            <div className="fit-activity-metrics">
              <div className="fit-activity-stat-box">
                <div className="fit-activity-stat-head">
                  <span className="fit-activity-stat-label"><i data-tone="water" aria-hidden="true" />{copy.today}</span>
                  <strong className="fit-activity-stat-val">
                    {number.format(summary.minutes)}
                    <small> / {number.format(summary.goal_minutes)} {copy.minuteUnit}</small>
                  </strong>
                </div>
                <span className="fit-activity-meter-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${Math.min(1, summary.progress)})` }} />
                </span>
              </div>
              <div className="fit-activity-stat-box">
                <div className="fit-activity-stat-head">
                  <span className="fit-activity-energy"><NavIcon name="flame" />{copy.energy}</span>
                  <strong className="fit-activity-stat-val">
                    {summary.estimated_kcal == null ? "—" : number.format(summary.estimated_kcal)}
                    <small> {t.plan.calorieUnit}</small>
                  </strong>
                </div>
              </div>
            </div>
          </div>
          {summary.partial && <p className="fit-activity-partial">{copy.partial}</p>}
        </div> : <p role="status" className="muted">{t.loading}</p>}
    </>}
    {!simple && <button type="button" className={daily ? "fit-activity-open-btn" : "secondary"} aria-disabled={busy}
      aria-haspopup="dialog"
      onClick={() => void update("open")}>
      <NavIcon name="plus" /><span>{copy.open}</span>
    </button>}
    {error && !open && <Notice status="alert">{error}</Notice>}
    {simple ? simpleForm : activityDialog}
    {logs && logs.length > 0 && (() => {
      const hiddenLogs = Math.max(0, logs.length - previewLimit);
      const visibleLogs = showAllLogs || hiddenLogs === 0 ? logs : logs.slice(0, previewLimit);
      return <div className="fit-activity-log-wrap">
        {!daily && <h2>{copy.today}</h2>}
        <ul className="fit-activity-log-list" aria-live="polite">
          {visibleLogs.map(entry => {
            const entryName = entry.name ?? copy.kinds[entry.kind];
            const entryDuration = copy.minutes.replace("{count}", number.format(entry.minutes));
            return <li className="fit-activity-log-item" key={entry.id}>
              <span className="fit-activity-log-icon" aria-hidden="true">
                <NavIcon name={activityKindIcons[entry.kind]} />
              </span>
              <div className="fit-activity-log-copy">
                <strong>{entryName}</strong>
                <small>
                  {entryDuration}
                  {entry.estimated_kcal != null && ` · ${copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}`}
                </small>
              </div>
              <button type="button" className="fit-activity-del-btn" disabled={busy}
                aria-label={`${t.journal.remove} ${entryName}, ${entryDuration}`} title={t.journal.remove}
                onClick={() => void remove(entry)}><NavIcon name="trash" /></button>
            </li>;
          })}
        </ul>
        {hiddenLogs > 0 && <button type="button" className="fit-list-toggle" aria-expanded={showAllLogs}
          onClick={() => setShowAllLogs(value => !value)}>
          <span>{showAllLogs ? t.journal.showLess : t.journal.moreActivities.replace("{count}", number.format(hiddenLogs))}</span>
          <NavIcon name="chevronDown" />
        </button>}
      </div>;
    })()}
    {confirmation}
  </section>;
}
