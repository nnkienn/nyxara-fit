import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange,
  type components, type PlanChange } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import "../week-plan.css";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];
type Item = components["schemas"]["PlanItem"];
// nnkienn: bảng đang mở trong một buổi: dời ngày, thêm bài, hoặc đổi/sửa/bỏ một bài
type Panel = { session: string; kind: "move" | "add" | "replace" | "load" | "remove"; position?: number };

// nnkienn: xem và chỉnh cùng một lộ trình cho chính chủ hoặc hồ sơ được quản lý
export function WeekPlan({ plan, profileId, today, onChange }: {
  plan: Plan; profileId: string; today?: string; onChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.planEdit;
  const [panel, setPanel] = useState<Panel>();
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const number = new Intl.NumberFormat(locale);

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
    if (kind === "load" || kind === "remove") return setPanel({ session: session.id, kind, position });
    void run(async () => {
      setChange(await previewPlanChange(browserApi, profileId, plan, session, locale,
        kind === "move" ? undefined : kind === "add" ? "add" : position));
      setPanel({ session: session.id, kind, position });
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

  // nnkienn: áp dụng ngay lựa chọn ngày hoặc bài vừa chạm
  function choose(value: string) {
    if (!change || !panel) return;
    const message = panel.kind === "move" ? copy.moved : panel.kind === "add" ? copy.added : copy.replaced;
    save(message, () => savePlanChange(browserApi, change, value));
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
    return rx.weight_kg ? `${text} · ${copy.weightValue.replace("{weight}", number.format(rx.weight_kg))}` : text;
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

  return <section ref={section} className="panel dashboard-week" id="fit-week" tabIndex={-1} aria-labelledby="fit-week-title" aria-busy={busy}>
    <header className="dashboard-section-header">
      <div>
        <h2 id="fit-week-title">{t.plan.title}</h2>
        <p>{t.plan.from} <time dateTime={plan.week_start}>{formatPlanDate(plan.week_start, locale)}</time></p>
      </div>
      {today && <Image className="dashboard-week-mascot" src={fitMascot} alt="" width={49} height={49} />}
    </header>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {busy && <p role="status" className="sr-only">{t.loading}</p>}
    <div className="dashboard-week-sessions">
      {plan.sessions.map(session => {
        const here = panel?.session === session.id ? panel : undefined;
        const exercises = session.items.filter(item => item.exercise_id).length;
        return <details className="dashboard-session fit-plan-session" key={session.id} data-today={session.day === today}
          data-editable={!!session.editable}>
          <summary>
            <span>
              <time dateTime={session.day}>{formatPlanDate(session.day, locale)}</time>
              {session.day === today && <small className="dashboard-session-today">{t.dashboard.today}</small>}
            </span>
            <span className="dashboard-session-count">
              {t.dashboard.exerciseCount.replace("{count}", number.format(exercises))}
            </span>
          </summary>
          <ol className="fit-plan-items">{session.items.map((item, index) => {
            const mine = here?.position === item.position ? here : undefined;
            return <li key={item.exercise_id ?? `slot-${item.position}`} className="fit-plan-item" data-open={!!mine}>
              <div className="fit-plan-item-head">
                <span className="fit-plan-number" aria-hidden="true">{number.format(index + 1)}</span>
                <div className="fit-plan-item-text">
                  <p className="dashboard-pattern">{t.plan.patterns[item.pattern]}</p>
                  {item.exercise_id
                    ? <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}`}>{item.name_vi}</Link>
                    : <p>{item.explanation}</p>}
                  {item.exercise_id && <p className="fit-plan-dose" data-empty={!item.prescription}>{dose(item)}</p>}
                </div>
                {session.editable && session.items.length > 1 && <div className="fit-plan-order">
                  <button type="button" className="icon-button" disabled={busy || index === 0}
                    aria-label={copy.moveUp.replace("{name}", name(item))}
                    onClick={event => reorder(event.currentTarget, session, index, -1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
                  </button>
                  <button type="button" className="icon-button" disabled={busy || index === session.items.length - 1}
                    aria-label={copy.moveDown.replace("{name}", name(item))}
                    onClick={event => reorder(event.currentTarget, session, index, 1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                </div>}
              </div>
              {session.editable && <div className="fit-plan-actions" role="group"
                aria-label={copy.actionsFor.replace("{name}", name(item))}>
                {item.exercise_id && <button type="button" className="secondary" disabled={busy}
                  onClick={event => open(event.currentTarget, session, "load", item.position)}>{copy.editLoad}</button>}
                <button type="button" className="secondary" disabled={busy}
                  onClick={event => open(event.currentTarget, session, "replace", item.position)}>{copy.replace}</button>
                <button type="button" className="icon-button fit-plan-remove" disabled={busy}
                  aria-label={`${copy.remove}: ${name(item)}`} title={copy.remove}
                  onClick={event => open(event.currentTarget, session, "remove", item.position)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                </button>
              </div>}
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
          {session.editable && <>
            {here?.kind === "add" && choices(copy.chooseAddition, copy.noAdditions)}
            {here?.kind === "move" && choices(copy.chooseDay, copy.noDays)}
            <div className="fit-plan-session-actions">
              <button type="button" className="secondary" disabled={busy}
                onClick={event => open(event.currentTarget, session, "add")}>+ {copy.add}</button>
              <button type="button" className="secondary" disabled={busy}
                onClick={event => open(event.currentTarget, session, "move")}>{copy.move}</button>
            </div>
          </>}
        </details>;
      })}
    </div>
  </section>;
}
