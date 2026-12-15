import { changeLabel, doseLabel, workoutCalendar } from "../../../../../../packages/shared/src/copy/workout";
import { loadFields, readLoad, type LoadFields } from "../../../../../../packages/shared/src/plan-edits";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange,
  type components, type PlanChange } from "@nyxara-fit/shared";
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
  const [picked, setSelected] = useState<string>();
  const [panel, setPanel] = useState<Panel>();
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const number = new Intl.NumberFormat(locale);
  const { days, legend } = workoutCalendar(plan, today, t, locale, report);
  const defaultDay = initialDay ?? (plan.sessions.find(item => item.editable) ?? plan.sessions[0])?.day;
  const current = days.find(item => item.day === picked) ?? days.find(item => item.day === defaultDay) ?? days[0];
  const { day: selected, session } = current;
  const [editingId, setEditingId] = useState<string>();
  const editing = session?.editable && editingId === session.id;
  // nnkienn: chỉ hiển thị số bài được giao
  const count = (item: Session) => item.items.filter(entry => entry.exercise_id).length;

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
  const name = (item: Item) => item.name_vi ?? t.plan.patterns[item.pattern];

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

  return <section ref={section} className="panel dashboard-week fit-plan" id="fit-week" tabIndex={-1}
    aria-labelledby="fit-week-title" aria-busy={busy}>
    <header className="fit-plan-header">
      <h2 id="fit-week-title">{t.plan.title}</h2>
      {fromWorkout ? <p>{t.workout.dayPicker}</p>
        : <p>{t.plan.from} <time dateTime={plan.week_start}>{formatPlanDate(plan.week_start, locale)}</time></p>}
    </header>
    <div className="fit-plan-days" role="group" aria-label={t.dashboard.weekDays}>
      {days.map(({ day, weekday, number, icon, label, heading, status }, index) =>
        <button key={day} type="button" className="fit-plan-day" disabled={busy} aria-pressed={day === selected}
          aria-label={`${heading}, ${label}`} data-status={status}
          tabIndex={day === selected ? 0 : -1} aria-current={day === today ? "date" : undefined}
          onKeyDown={event => navigateDay(event, index)} onClick={() => pick(day)}>
          <span>{weekday}</span><strong>{number}</strong><NavIcon name={icon} />
        </button>)}
    </div>
    <div className="fit-plan-legend" aria-hidden="true">
      {Array.from(legend, ([icon, label]) => <span key={icon}><NavIcon name={icon} />{label}</span>)}
    </div>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {busy && <p role="status" className="sr-only">{t.loading}</p>}
    <div className="fit-plan-day-view" key={selected}>
      <div className="fit-plan-day-head">
        <div>
          <h3><time dateTime={selected}>{current.heading}</time></h3>
          <p><small className="fit-plan-status" data-status={current.status}>
            <NavIcon name={current.icon} />{current.label}</small>
            {session && t.dashboard.exerciseCount.replace("{count}", number.format(count(session)))}</p>
        </div>
        {session?.editable && <button type="button" className={editing ? "button" : "secondary"} disabled={busy}
          aria-pressed={editing} onClick={() => { setEditingId(editing ? undefined : session.id); setPanel(undefined); }}>
          {editing ? copy.finish : copy.editSession}</button>}
      </div>
      {current.result && <p className="fit-plan-result" aria-live="polite">
        <strong>{t.workout.dayResult}</strong>{current.result}</p>}
      {!session ? <p className="fit-plan-empty"><NavIcon name="moon" />{copy.restHint}</p> : <>
        {session.editable && !editing && <p className="fit-plan-hint">{copy.editHint}</p>}
        {fromWorkout && selected === today && session.status === "today" && !editing &&
          <Link className="button fit-plan-start" href="/app/workout"><NavIcon name="play" />{t.workout.open}</Link>}
        {today && session.id === pullForwardId && !editing && <button type="button" className="secondary" disabled={busy}
          onClick={() => void run(async () => {
            onChange(await savePlanChange(browserApi, { path: path(session), revision }, today));
            router.replace("/app/workout");
          })}>{t.workout.pullForward}</button>}
        {session.status === "ended" ? <p className="fit-plan-hint">{t.workout.overviewTitles.ended}</p>
        : session.status === "missed" && session.can_reschedule ? <>
          <p className="fit-plan-hint">{copy.missedHint}</p>
          {panel?.kind !== "move" && <button type="button" className="secondary" disabled={busy}
            onClick={event => open(event.currentTarget, session, "move")}>{copy.moveDay}</button>}
        </> : session.status !== "skipped" && !session.editable && <p className="fit-plan-hint">{copy.locked}</p>}
        {current.result && <h4>{t.workout.scheduled}</h4>}
        <ol className="fit-plan-items" data-editing={editing || undefined}>{session.items.map((item, index) => {
          const mine = panel?.position === item.position ? panel : undefined;
          const text = <span className="fit-plan-text">
            <small>{t.plan.patterns[item.pattern]}</small>
            <strong>{item.exercise_id ? item.name_vi : item.explanation}</strong>
            {item.exercise_id && <em data-empty={!item.prescription || undefined}>{item.prescription ? doseLabel(t, number, item.prescription) : copy.noLoad}</em>}
          </span>;
          return <li key={item.exercise_id ?? `slot-${item.position}`} className="fit-plan-item" data-open={!!mine || undefined}>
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
        {!editing && (session.editable || session.can_undo_skip) &&
          <button type="button" className="secondary" disabled={busy} onClick={() => changeRest(session)}>
            {session.can_undo_skip ? copy.undoSkip : session.status === "today" ? copy.skipToday : copy.skipSession}
          </button>}
        {panel?.kind === "move" && choices(copy.chooseDay, copy.noDays)}
        {editing && <>
          {panel?.kind === "add" && choices(copy.chooseAddition, copy.noAdditions)}
          <div className="fit-plan-session-actions">
            <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "add")}>+ {copy.add}</button>
            {session.can_reschedule && <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "move")}>{copy.move}</button>}
          </div>
        </>}
      </>}
    </div>
    {!!plan.load_changes?.length && <section className="flow">
      <h3>{t.workout.changes}</h3>
      {plan.load_changes.map(change => <div key={change.exercise_id}>
        <strong>{change.name_vi}</strong>
        <p>{changeLabel(t, number, change)}</p>
        <p className="fit-plan-hint">{change.decision.reason}</p>
      </div>)}
    </section>}
  </section>;
}
