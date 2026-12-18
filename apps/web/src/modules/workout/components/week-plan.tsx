import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  apiData, changeLabel, doseLabel, exerciseExplanation, exerciseName, FitApiError,
  formatExerciseCount, formatPlanDate, loadFields, previewPlanChange, readLoad, savePlanChange,
  setList, workoutCalendar, type components, type LoadFields, type PlanChange,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import "../week-plan.css";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];
type Item = components["schemas"]["PlanItem"];
// nnkienn: bảng đang mở trong buổi đang xem: dời ngày, thêm bài, hoặc đổi/sửa/bỏ một bài
type Panel = { kind: "move" | "add" | "replace" | "load" | "remove"; position?: number };

// nnkienn: dùng cùng ô nhập khi chỉnh lịch và trước hiệp đầu
export function LoadInputs({ rx }: { rx?: Item["prescription"] }) {
  const { t: { planEdit: copy } } = useFitCopy();
  const fields = loadFields(rx);
  return <>
    <div className="fit-plan-fields">
      <label>{copy.sets}<input name="sets" type="number" inputMode="numeric" min={1} max={30} required
        defaultValue={fields.sets} /></label>
      <label>{copy.repMin}<input name="rep_min" type="number" inputMode="numeric" min={4} max={100} required
        defaultValue={fields.rep_min} /></label>
      <label>{copy.repMax}<input name="rep_max" type="number" inputMode="numeric" min={4} max={100} required
        defaultValue={fields.rep_max} /></label>
      <label>{copy.weight}<input name="weight_kg" type="text" inputMode="decimal" defaultValue={fields.weight_kg} /></label>
      <label>{copy.weightStep}<input name="weight_step_kg" type="text" inputMode="decimal" defaultValue={fields.weight_step_kg} /></label>
    </div>
    <p className="fit-plan-hint">{copy.weightHint}</p>
  </>;
}

// nnkienn: đọc đúng các trường của biểu mẫu mức tập
export function formLoad(form: HTMLFormElement) {
  const data = new FormData(form);
  const fields = loadFields();
  for (const key of Object.keys(fields) as (keyof LoadFields)[]) fields[key] = String(data.get(key) ?? "");
  return readLoad(fields);
}

// nnkienn: dải 7 ngày, xem gọn buổi của ngày đang chọn, bấm «Sửa buổi» mới hiện thao tác chỉnh
export function WeekPlan({ plan, profileId, today, initialDay, report, pullForwardId, onChange, fromWorkout = false }: {
  plan: Plan; profileId: string; today?: string; fromWorkout?: boolean; onChange: (plan: Plan | null) => void;
  initialDay?: string; report?: components["schemas"]["ActivityReport"]; pullForwardId?: string | null;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.planEdit;
  const router = useRouter();
  // nnkienn: đồng bộ lại ngày được chọn khi tham số day trên URL thay đổi
  const [selection, setSelection] = useState<{ base?: string; day?: string }>({});
  const picked = selection.base === initialDay ? selection.day : undefined;
  const setSelected = (day: string | undefined) => setSelection({ base: initialDay, day });
  const [panel, setPanel] = useState<Panel>();
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLDivElement>(null);
  const number = new Intl.NumberFormat(locale);
  const { days } = workoutCalendar(plan, t, locale, report);
  const defaultDay = initialDay ?? plan.default_day ?? days[0]?.day;
  const current = days.find(item => item.day === picked) ?? days.find(item => item.day === defaultDay) ?? days[0];
  const { day: selected, session } = current;
  const [editingId, setEditingId] = useState<string>();
  const editing = session?.editable && editingId === session.id;

  // nnkienn: trả tiêu điểm về nút đã bấm, nút bên cạnh nếu nó vừa bị khoá, hoặc đầu mục khi bài đã đổi
  useEffect(() => {
    const button = trigger.current;
    if (busy || panel || !button) return;
    const target = !button.isConnected ? section.current
      : button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>("button:not(:disabled)") : button;
    target?.focus();
  }, [busy, panel]);

  // nnkienn: đồng bộ lại tuần khi API báo lộ trình hoặc buổi đã thay đổi
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (failure instanceof FitApiError && (failure.status === 404 || failure.status === 409)) {
        setPanel(undefined);
        try {
          onChange(apiData(await browserApi.GET("/plans/{profile_id}", {
            params: { path: { profile_id: profileId } },
          })));
          setError(errorText(failure, copy.changed));
        } catch (refreshError) {
          setError(errorText(refreshError, t.setup.loadError));
        }
      } else {
        setError(errorText(failure, t.error));
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // nnkienn: mở bảng của một buổi; dời ngày, thêm và đổi bài lấy lựa chọn đã lọc từ backend
  function open(button: HTMLButtonElement, session: Session, kind: Panel["kind"], position?: number) {
    trigger.current = button;
    setChange(undefined);
    setError("");
    setNotice("");
    if (kind === "load" || kind === "remove") return setPanel({ kind, position });
    void run(async () => {
      setChange(await previewPlanChange(browserApi, profileId, plan, session, locale,
        kind === "move" ? undefined : kind === "add" ? "add" : position));
      setPanel({ kind, position });
    });
  }

  // nnkienn: ghi một thay đổi, nhận lại lộ trình chính thức rồi đóng bảng
  function save(message: string, request: () => Promise<Plan>) {
    void run(async () => {
      onChange(await request());
      setNotice(message);
      setPanel(undefined);
    });
  }

  const path = (session: Session) => ({ profile_id: profileId, session_id: session.id });
  const revision = plan.revision ?? 0;
  const name = (item: Item) => item.name_vi ? exerciseName(locale, item) : t.plan.patterns[item.pattern];

  // nnkienn: áp dụng ngay lựa chọn ngày hoặc bài vừa chạm; dời ngày thì dải ngày đi theo buổi
  function choose(value: string) {
    if (!change || !panel) return;
    const message = panel.kind === "move" ? copy.moved : panel.kind === "add" ? copy.added : copy.replaced;
    save(message, async () => {
      const next = await savePlanChange(browserApi, change, value);
      if (panel.kind === "move") setSelected(value);
      return next;
    });
  }

  // nnkienn: giữ ngày đang xem sau khi chọn nghỉ hoặc hoàn tác
  function changeRest(session: Session) {
    const skipped = !session.can_undo_skip;
    save(skipped ? copy.sessionStatus.skipped : copy.restored, async () => {
      const next = apiData(await browserApi.PUT("/plans/{profile_id}/sessions/{session_id}/rest", {
        params: { path: path(session) }, body: { revision, skipped },
      }));
      setSelected(session.day);
      return next;
    });
  }

  // nnkienn: đổi chỗ bài với bài liền trước hoặc liền sau
  function reorder(button: HTMLButtonElement, session: Session, index: number, step: -1 | 1) {
    trigger.current = button;
    const positions = session.items.map(item => item.position);
    [positions[index], positions[index + step]] = [positions[index + step], positions[index]];
    save(copy.reordered, async () => apiData(await browserApi.PUT("/plans/{profile_id}/sessions/{session_id}/order", {
      params: { path: path(session) }, body: { positions, revision },
    })));
  }

  // nnkienn: gửi số hiệp, lần và tạ; backend kiểm giới hạn và báo lỗi bằng chữ
  function saveLoad(event: FormEvent<HTMLFormElement>, session: Session, position: number) {
    event.preventDefault();
    const load = formLoad(event.currentTarget);
    if (!load) { setError(t.workout.invalidLoad); return; }
    save(copy.saved, async () => apiData(await browserApi.PUT(
      "/plans/{profile_id}/sessions/{session_id}/exercises/{position}/prescription", {
        params: { path: { ...path(session), position } },
        body: { ...load, revision },
      })));
  }

  // nnkienn: chỉ xoá sau khi người dùng xác nhận trong thẻ của chính bài đó
  function remove(session: Session, position: number) {
    save(copy.removed, async () => apiData(await browserApi.DELETE(
      "/plans/{profile_id}/sessions/{session_id}/exercises/{position}", {
        params: { path: { ...path(session), position }, query: { revision } },
      })));
  }

  const choices = (label: string, empty: string) => <div className="fit-plan-panel" role="group" aria-label={label}>
    <p className="fit-plan-panel-title">{label}</p>
    {change?.options.length ? <>
      <p className="fit-plan-hint">{copy.tapToApply}</p>
      <div className="fit-plan-chips">
        {change.options.map((option, index) => <button key={option.value} type="button" className="secondary"
          disabled={busy} autoFocus={index === 0} onClick={() => choose(option.value)}>{option.label}</button>)}
      </div>
    </> : <Notice>{empty}</Notice>}
    <button type="button" className="text-button" disabled={busy} onClick={() => setPanel(undefined)}>{t.security.cancel}</button>
  </div>;

  // nnkienn: đổi ngày đang xem thì đóng chế độ sửa và bảng đang mở
  function pick(day: string) {
    trigger.current = null;
    setSelected(day);
    setError("");
    setEditingId(undefined);
    setPanel(undefined);
    setNotice("");
  }

  // nnkienn: dùng phím mũi tên để chọn ngày và di chuyển tiêu điểm cùng lúc
  function navigateDay(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowLeft" ? -1 : 1) + days.length) % days.length;
    pick(days[next].day);
    event.currentTarget.parentElement?.querySelectorAll("button")[next].focus();
  }

  // nnkienn: đóng bảng chỉnh sửa đang mở khi nhấn Escape và trả tiêu điểm về nút mở
  function handlePanelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && panel && !busy) {
      event.stopPropagation();
      setPanel(undefined);
    }
  }

  return <div ref={section} className="fit-plan-wrap" id="fit-week" tabIndex={-1}
    aria-labelledby="fit-week-title" aria-busy={busy} onKeyDown={handlePanelKeyDown}>
    <section className="panel fit-plan-strip" aria-labelledby="fit-week-title">
      <h2 id="fit-week-title" className={fromWorkout ? "sr-only" : "fit-plan-strip-title"}>{fromWorkout ? t.dashboard.weekDays : t.plan.title}</h2>
      <p className="sr-only">{fromWorkout ? t.workout.dayPicker
        : <>{t.plan.from} <time dateTime={plan.week_start}>{formatPlanDate(plan.week_start, locale)}</time></>}</p>
      <div className="fit-plan-days" role="group" aria-label={t.dashboard.weekDays}>
        {days.map(({ day, weekday, number, icon, label, heading, status }, index) =>
          <button key={day} type="button" className="fit-plan-day" disabled={busy} aria-pressed={day === selected}
            aria-label={`${heading}, ${label}`} data-status={status}
            tabIndex={day === selected ? 0 : -1} aria-current={day === today ? "date" : undefined}
            onKeyDown={event => navigateDay(event, index)} onClick={() => pick(day)}>
            <span>{weekday}</span><strong>{number}</strong><NavIcon name={icon} />
          </button>)}
      </div>
    </section>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {busy && <p role="status" className="sr-only">{t.loading}</p>}
    <section className="panel fit-plan-day-card" key={selected} aria-label={current.heading}>
      <header className="fit-plan-day-head">
        <div className="fit-plan-day-meta">
          <h3><time dateTime={selected}>{current.heading}</time></h3>
          <p><small className="fit-plan-status" data-status={current.status}>
            <NavIcon name={current.icon} />{current.label}</small>
            {session && <span>{formatExerciseCount(t, number, session.exercise_count ?? 0)}</span>}</p>
        </div>
        {session?.editable && <button type="button" className={editing ? "button fit-plan-edit-btn" : "secondary fit-plan-edit-btn"} disabled={busy}
          aria-pressed={editing} onClick={() => { setEditingId(editing ? undefined : session.id); setPanel(undefined); }}>
          {editing ? copy.finish : copy.editSession}</button>}
      </header>
      {current.result && <div className="fit-plan-result" aria-live="polite">
        <NavIcon name="check" />
        <span><strong>{t.workout.dayResult}:</strong> {current.result}</span>
      </div>}
      {!session ? <div className="fit-plan-empty">
        <NavIcon name="moon" />
        <strong>{copy.restDay}</strong>
        <p>{copy.restHint}</p>
      </div> : <>
        {fromWorkout && selected === today && session.status === "today" && !editing &&
          <div className="fit-plan-cta-row">
            <Link className="button fit-plan-start" href="/app/workout"><NavIcon name="play" />{t.workout.open}</Link>
          </div>}
        {today && session.id === pullForwardId && !editing && <div className="fit-plan-cta-row">
          <button type="button" className="button fit-plan-start" disabled={busy}
            onClick={() => void run(async () => {
              onChange(await savePlanChange(browserApi, { path: path(session), revision }, today));
              router.replace("/app/workout");
            })}>{t.workout.pullForward}</button>
        </div>}
        {session.status === "ended" && <p className="fit-plan-notice-line">{t.workout.overviewTitles.ended}</p>}
        {session.status === "missed" && session.can_reschedule && <div className="fit-plan-callout">
          <p className="fit-plan-hint">{copy.missedHint}</p>
          {panel?.kind !== "move" && <button type="button" className="secondary" disabled={busy}
            onClick={event => open(event.currentTarget, session, "move")}>{copy.moveDay}</button>}
        </div>}
        <ol className="fit-plan-items" data-editing={editing || undefined}>{session.items.map((item, index) => {
          const mine = panel?.position === item.position ? panel : undefined;
          const emptySlot = !item.exercise_id;
          // nnkienn: hiển thị số hiệp đã ghi trong buổi thay cho "Chưa đặt số hiệp, số lần" khi đã có hiệp
          const loggedSetsCount = item.sets_completed ?? 0;
          const loggedSummary = item.logged_sets?.length ? setList(t, number, item.logged_sets) : "";
          const loggedText = loggedSetsCount > 0
            ? (loggedSummary
              ? (loggedSetsCount === 1 ? copy.loggedSetsOne : copy.loggedSets)
                .replace("{sets}", number.format(loggedSetsCount))
                .replace("{summary}", loggedSummary)
              : (loggedSetsCount === 1 ? copy.loggedSetsCountOne : copy.loggedSetsCount)
                .replace("{sets}", number.format(loggedSetsCount)))
            : "";
          const doseDisplay = item.prescription
            ? (loggedText ? `${doseLabel(t, number, item.prescription)} · ${loggedText}` : doseLabel(t, number, item.prescription))
            : (loggedText || copy.noLoad);
          const text = <span className="fit-plan-text">
            <small>{t.plan.patterns[item.pattern]}</small>
            <strong>{item.exercise_id ? exerciseName(locale, item) : exerciseExplanation(locale, item)}</strong>
            {item.exercise_id && <em data-empty={(!item.prescription && !loggedSetsCount) || undefined}>{doseDisplay}</em>}
          </span>;
          return <li key={item.exercise_id ?? `slot-${item.position}`} className="fit-plan-item"
            data-empty={emptySlot || undefined} data-open={!!mine || undefined}>
            {!editing ? (item.exercise_id
              ? <Link className="fit-plan-row" href={`/exercises/${encodeURIComponent(item.exercise_id)}${fromWorkout ? "?from=workout" : ""}`}>
                <b className="fit-plan-number">{number.format(index + 1)}</b>{text}<NavIcon name="forward" />
              </Link>
              : <div className="fit-plan-row"><b className="fit-plan-number">{number.format(index + 1)}</b>{text}</div>)
              : <>
                <div className="fit-plan-row">
                  <div className="fit-plan-order">
                    <button type="button" className="icon-button" disabled={busy || index === 0}
                      aria-label={copy.moveUp.replace("{name}", name(item))}
                      onClick={event => reorder(event.currentTarget, session, index, -1)}>
                      <NavIcon name="up" />
                    </button>
                    <button type="button" className="icon-button" disabled={busy || index === session.items.length - 1}
                      aria-label={copy.moveDown.replace("{name}", name(item))}
                      onClick={event => reorder(event.currentTarget, session, index, 1)}>
                      <NavIcon name="down" />
                    </button>
                  </div>
                  {text}
                </div>
                <div className="fit-plan-actions" role="group" aria-label={copy.actionsFor.replace("{name}", name(item))}>
                  {item.exercise_id && !item.prescription?.hold_seconds && <button type="button" className="secondary" disabled={busy}
                    onClick={event => open(event.currentTarget, session, "load", item.position)}>{item.prescription ? copy.editLoad : t.workout.setReps}</button>}
                  <button type="button" className="secondary" disabled={busy}
                    onClick={event => open(event.currentTarget, session, "replace", item.position)}>{copy.replace}</button>
                  <button type="button" className="icon-button fit-plan-remove" disabled={busy}
                    aria-label={`${copy.remove}: ${name(item)}`} title={copy.remove}
                    onClick={event => open(event.currentTarget, session, "remove", item.position)}>
                    <NavIcon name="trash" />
                  </button>
                </div>
              </>}
            {mine?.kind === "replace" && choices(copy.chooseExercise, copy.noExercises)}
            {mine?.kind === "load" && <form className="fit-plan-panel fit-plan-load"
              aria-label={copy.editLoad} onSubmit={event => saveLoad(event, session, item.position)}>
              <p className="fit-plan-panel-title">{copy.editLoad}</p>
              <LoadInputs rx={item.prescription} />
              <div className="actions">
                <button className="button" disabled={busy}>{copy.save}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => setPanel(undefined)}>{t.security.cancel}</button>
              </div>
            </form>}
            {mine?.kind === "remove" && <div className="fit-plan-panel fit-plan-confirm" role="group"
              aria-label={copy.removeConfirm.replace("{name}", name(item))}>
              <p className="fit-plan-panel-title">{copy.removeConfirm.replace("{name}", name(item))}</p>
              <div className="actions">
                <button type="button" className="danger-button" disabled={busy} autoFocus
                  onClick={() => remove(session, item.position)}>{copy.remove}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => setPanel(undefined)}>{copy.keep}</button>
              </div>
            </div>}
          </li>;
        })}</ol>
        {panel?.kind === "move" && <div className="fit-plan-pad">{choices(copy.chooseDay, copy.noDays)}</div>}
        {editing && <div className="fit-plan-edit-foot">
          {panel?.kind === "add" && choices(copy.chooseAddition, copy.noAdditions)}
          <div className="fit-plan-session-actions">
            <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "add")}>+ {copy.add}</button>
            {session.can_reschedule && <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "move")}>{copy.move}</button>}
          </div>
        </div>}
        {!editing && (session.editable || session.can_undo_skip || (session.status !== "skipped" && !session.editable)) && <footer className="fit-plan-footer">
          {session.status !== "skipped" && !session.editable ? <p className="fit-plan-lock-note">{copy.locked}</p>
            : <button type="button" className="fit-plan-skip-btn" disabled={busy} onClick={() => changeRest(session)}>
              {session.can_undo_skip ? copy.undoSkip : session.status === "today" ? copy.skipToday : copy.skipSession}
            </button>}
        </footer>}
      </>}
    </section>
    {!!plan.load_changes?.length && <section className="panel fit-plan-changes">
      <h3>{t.workout.changes}</h3>
      <ul>{plan.load_changes.map(entry => <li key={entry.exercise_id} data-action={entry.decision.action}>
        <strong>{exerciseName(locale, entry)}</strong>
        <p className="fit-plan-change-dose">{changeLabel(t, number, entry)}</p>
        <p className="fit-plan-hint">{entry.decision.reason}</p>
      </li>)}</ul>
    </section>}
  </div>;
}
