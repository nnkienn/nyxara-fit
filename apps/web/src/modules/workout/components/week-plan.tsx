import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange, shiftCalendarDay,
  type components, type PlanChange } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import "../week-plan.css";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];
type Item = components["schemas"]["PlanItem"];
// nnkienn: bảng đang mở trong buổi đang xem: dời ngày, thêm bài, hoặc đổi/sửa/bỏ một bài
type Panel = { kind: "move" | "add" | "replace" | "load" | "remove"; position?: number };

// nnkienn: dải 7 ngày, xem gọn buổi của ngày đang chọn, bấm «Sửa buổi» mới hiện thao tác chỉnh
export function WeekPlan({ plan, profileId, today, initialDay, onChange, fromWorkout = false }: {
  plan: Plan; profileId: string; today?: string; fromWorkout?: boolean; onChange: (plan: Plan | null) => void;
  initialDay?: string;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.planEdit;
  const [picked, setSelected] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const number = new Intl.NumberFormat(locale);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const days = Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(plan.week_start, offset));
  const defaultDay = initialDay ?? (plan.sessions.find(item => item.editable) ?? plan.sessions[0])?.day;
  const selected = picked && days.includes(picked) ? picked : defaultDay && days.includes(defaultDay) ? defaultDay : plan.week_start;
  const session = plan.sessions.find(item => item.day === selected);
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
    const form = new FormData(event.currentTarget);
    const value = (key: string) => form.get(key) === "" ? null : Number(form.get(key));
    save(copy.saved, async () => apiData(await browserApi.PUT(
      "/plans/{profile_id}/sessions/{session_id}/exercises/{position}/prescription", {
        params: { path: { ...path(session), position } },
        body: {
          sets: Number(form.get("sets")), rep_min: Number(form.get("rep_min")), rep_max: Number(form.get("rep_max")),
          weight_kg: value("weight_kg"), weight_step_kg: value("weight_step_kg"), revision,
        },
      })));
  }

  // nnkienn: chỉ xoá sau khi người dùng xác nhận trong thẻ của chính bài đó
  function remove(session: Session, position: number) {
    save(copy.removed, async () => apiData(await browserApi.DELETE(
      "/plans/{profile_id}/sessions/{session_id}/exercises/{position}", {
        params: { path: { ...path(session), position }, query: { revision } },
      })));
  }

  const dose = (item: Item) => {
    const rx = item.prescription;
    if (!rx) return copy.noLoad;
    const reps = rx.rep_min === rx.rep_max ? number.format(rx.rep_min)
      : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`;
    const text = t.workout.prescription.replace("{sets}", number.format(rx.sets)).replace("{reps}", reps);
    return rx.weight_kg ? `${text}, ${copy.weightValue.replace("{weight}", number.format(rx.weight_kg))}` : text;
  };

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
    setSelected(day);
    setEditing(false);
    setPanel(undefined);
    setNotice("");
  }

  return <section ref={section} className="panel dashboard-week fit-plan" id="fit-week" tabIndex={-1}
    aria-labelledby="fit-week-title" aria-busy={busy}>
    <header className="fit-plan-header">
      <h2 id="fit-week-title">{t.plan.title}</h2>
      <p>{t.plan.from} <time dateTime={plan.week_start}>{formatPlanDate(plan.week_start, locale)}</time></p>
    </header>
    <div className="fit-plan-days" role="group" aria-label={t.dashboard.weekDays}>
      {days.map(day => {
        const item = plan.sessions.find(entry => entry.day === day);
        // nnkienn: giữ mốc hôm nay trên ngày nghỉ hoặc buổi đã hoàn tất
        const dayStatus = item ? copy.sessionStatus[item.status] : copy.restDay;
        const labels = day === today && item?.status !== "today" ? [t.dashboard.today, dayStatus] : [dayStatus];
        return <button key={day} type="button" className="fit-plan-day" aria-pressed={day === selected}
          data-today={day === today} aria-current={day === today ? "date" : undefined}
          aria-label={`${formatPlanDate(day, locale)}, ${labels.join(", ")}`}
          onClick={() => pick(day)}>
          <span>{weekday.format(new Date(`${day}T00:00:00Z`))}</span>
          <strong>{number.format(Number(day.slice(8)))}</strong>
          {labels.map(label => <small key={label}>{label}</small>)}
        </button>;
      })}
    </div>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {busy && <p role="status" className="sr-only">{t.loading}</p>}
    <div className="fit-plan-day-view" key={selected}>
      <div className="fit-plan-day-head">
        <div>
          <h3><time dateTime={selected}>{formatPlanDate(selected, locale)}</time></h3>
          <p>{session
            ? t.dashboard.exerciseCount.replace("{count}", number.format(count(session))) : copy.restDay}</p>
        </div>
        {session?.editable && <button type="button" className={editing ? "button" : "secondary"} disabled={busy}
          aria-pressed={editing} onClick={() => { setEditing(!editing); setPanel(undefined); }}>
          {editing ? copy.finish : copy.editSession}</button>}
      </div>
      {!session ? <p className="fit-plan-empty">{copy.restHint}</p> : <>
        {!session.editable && <p className="fit-plan-hint">{copy.locked}</p>}
        <ol className="fit-plan-items" data-editing={editing || undefined}>{session.items.map((item, index) => {
          const mine = panel?.position === item.position ? panel : undefined;
          const text = <span className="fit-plan-text">
            <small>{t.plan.patterns[item.pattern]}</small>
            <strong>{item.exercise_id ? item.name_vi : item.explanation}</strong>
            {item.exercise_id && <em data-empty={!item.prescription || undefined}>{dose(item)}</em>}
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
                  {item.exercise_id && <button type="button" className="secondary" disabled={busy}
                    onClick={event => open(event.currentTarget, session, "load", item.position)}>{copy.editLoad}</button>}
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
              <div className="fit-plan-fields">
                <label>{copy.sets}<input name="sets" type="number" inputMode="numeric" min={1} max={30} required autoFocus
                  defaultValue={item.prescription?.sets ?? 3} /></label>
                <label>{copy.repMin}<input name="rep_min" type="number" inputMode="numeric" min={4} max={100} required
                  defaultValue={item.prescription?.rep_min ?? 8} /></label>
                <label>{copy.repMax}<input name="rep_max" type="number" inputMode="numeric" min={4} max={100} required
                  defaultValue={item.prescription?.rep_max ?? 12} /></label>
                <label>{copy.weight}<input name="weight_kg" type="number" inputMode="decimal" min={0.5} max={1000} step={0.5}
                  defaultValue={item.prescription?.weight_kg ?? ""} /></label>
                <label>{copy.weightStep}<input name="weight_step_kg" type="number" inputMode="decimal" min={0.5} max={1000} step={0.5}
                  defaultValue={item.prescription?.weight_kg ? item.prescription.weight_step_kg : ""} /></label>
              </div>
              <p className="fit-plan-hint">{copy.weightHint}</p>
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
        {editing && <>
          {panel?.kind === "add" && choices(copy.chooseAddition, copy.noAdditions)}
          {panel?.kind === "move" && choices(copy.chooseDay, copy.noDays)}
          <div className="fit-plan-session-actions">
            <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "add")}>+ {copy.add}</button>
            <button type="button" className="secondary" disabled={busy}
              onClick={event => open(event.currentTarget, session, "move")}>{copy.move}</button>
          </div>
        </>}
      </>}
    </div>
  </section>;
}
