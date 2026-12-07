import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange,
  type components, type PlanChange } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ChangeOptions } from "./change-options";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];

// nnkienn: xem và chỉnh cùng một lộ trình cho chính chủ hoặc hồ sơ được quản lý
export function WeekPlan({ plan, profileId, today, onChange }: {
  plan: Plan; profileId: string; today?: string; onChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.planEdit;
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const number = new Intl.NumberFormat(locale);

  useEffect(() => {
    if (!busy && !change) editButton.current?.focus();
  }, [busy, change]);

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
        setChange(undefined);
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

  // nnkienn: chỉ mở bảng chọn sau khi backend trả các lựa chọn được phép
  function preview(button: HTMLButtonElement, session: Session, position?: number) {
    editButton.current = button;
    void run(async () => setChange(await previewPlanChange(browserApi, profileId, plan, session, locale, position)));
  }

  // nnkienn: cập nhật lộ trình bằng phản hồi chính thức sau khi người dùng xác nhận
  function confirm(value: string) {
    if (!change) return;
    void run(async () => {
      onChange(await savePlanChange(browserApi, change, value));
      setNotice(change.position === undefined ? copy.moved : copy.replaced);
      setChange(undefined);
    });
  }

  return <section className="panel dashboard-week" id="fit-week" tabIndex={-1} aria-labelledby="fit-week-title" aria-busy={busy}>
    <header className="dashboard-section-header">
      <div>
        <h2 id="fit-week-title">{t.plan.title}</h2>
        <p>{t.plan.from} <time dateTime={plan.week_start}>{formatPlanDate(plan.week_start, locale)}</time></p>
      </div>
      {today && <Image className="dashboard-week-mascot" src={fitMascot} alt="" width={49} height={49} />}
    </header>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {busy && <p role="status">{t.loading}</p>}
    {change && <ChangeOptions busy={busy} options={change.options}
      label={change.position === undefined ? copy.chooseDay : copy.chooseExercise}
      empty={change.position === undefined ? copy.noDays : copy.noExercises}
      onConfirm={confirm} onCancel={() => setChange(undefined)} />}
    <div className="dashboard-week-sessions" hidden={!!change}>
      {plan.sessions.map(session => <details className="dashboard-session" key={session.id} data-today={session.day === today}>
        <summary>
          <span>
            <time dateTime={session.day}>{formatPlanDate(session.day, locale)}</time>
            {session.day === today && <small className="dashboard-session-today">{t.dashboard.today}</small>}
          </span>
          <span className="dashboard-session-count">
            {t.dashboard.exerciseCount.replace("{count}", number.format(session.items.filter(item => item.exercise_id).length))}
          </span>
        </summary>
        <button className="secondary" type="button" disabled={busy}
          onClick={event => preview(event.currentTarget, session)}>{copy.move}</button>
        <ul>{session.items.map(item => <li key={item.position}>
          <p className="dashboard-pattern">{t.plan.patterns[item.pattern]}</p>
          {item.exercise_id && <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}`}>{item.name_vi}</Link>}
          <p>{item.explanation}</p>
          <button className="text-button" type="button" disabled={busy}
            aria-label={`${copy.replace}: ${item.name_vi ?? t.plan.patterns[item.pattern]}`}
            onClick={event => preview(event.currentTarget, session, item.position)}>
            {copy.replace}
          </button>
        </li>)}</ul>
      </details>)}
    </div>
  </section>;
}
