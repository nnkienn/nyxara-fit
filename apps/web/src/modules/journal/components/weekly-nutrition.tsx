import { formatPlanDate, nutritionDayLabel, type components } from "@nyxara-fit/shared";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useActivityReport } from "../use-activity-report";

type Summary = components["schemas"]["WeeklySummary"];

// nnkienn: giữ cảnh báo bữa thiếu cho đúng ngày trong nhật ký và báo cáo ngày
export function DayNutritionNotice({ profileId, day }: { profileId: string; day: string }) {
  const { t } = useFitCopy();
  const { summary, error, retry } = useActivityReport(profileId, "weekly-summary", day);
  if (error) return <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>;
  const point = summary?.nutrition?.days.find(entry => entry.day === day);
  return point?.status === "possibly_underlogged" ? <Notice>{t.nutrition.possibly_underlogged}</Notice> : null;
}

// nnkienn: cùng chuỗi tuần do máy chủ trả về trên lịch và báo cáo
export function WorkoutStreak({ weeks }: { weeks: number }) {
  const { t, locale } = useFitCopy();
  return weeks > 0 ? <span className="fit-tag">
    <NavIcon name="flame" />{t.dashboard.streak.replace("{count}", weeks.toLocaleString(locale))}
  </span> : null;
}

// nnkienn: tổng kết tuần chỉ dùng số liệu và phân loại của backend
export function WeeklyNutrition({ summary }: { summary: Summary }) {
  const { t, locale } = useFitCopy();
  const { nutrition, trend_kg, workout_streak_weeks } = summary;
  const number = new Intl.NumberFormat(locale);
  return <section className="panel flow fit-report-week">
    <div className="actions"><h2>{t.nutrition.weekly}</h2><WorkoutStreak weeks={workout_streak_weeks} /></div>
    {locale === "vi" && <p>{summary.message}</p>}
    <p>{t.freeActivity.days} · {number.format(summary.report.current.totals.active_days)}</p>
    <p>{t.freeActivity.summary.replace("{count}", number.format(summary.report.current.totals.activity_minutes))}</p>
    <dl className="fit-report-values">
      <div><dt>{t.nutrition.inTarget}</dt><dd>{nutrition
        ? `${number.format(nutrition.days_in_target)}/${number.format(nutrition.days_logged)}` : t.journal.noValue}</dd></div>
      <div><dt>{t.nutrition.trend}</dt><dd>{trend_kg == null
        ? t.journal.noValue : `${number.format(trend_kg)} ${t.journal.kg}`}</dd></div>
    </dl>
    {nutrition?.days.map(point => point.status === "possibly_underlogged" &&
      <Notice key={point.day}>{nutritionDayLabel(point, t, locale)}</Notice>)}
  </section>;
}

const statuses = ["within_target", "outside_target", "possibly_underlogged", "unlogged"] as const;

// nnkienn: chỉ đổi tỷ lệ hiển thị, tháng không có mục tiêu hay phân loại từng ngày
export function CalorieChart({ report, nutrition }: { report: Summary["report"]; nutrition?: Summary["nutrition"] }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const number = new Intl.NumberFormat(locale);
  const days = nutrition?.days ?? report.days.map(({ day, nutrition }) => ({
    day, consumed_calories: nutrition?.consumed_calories, calorie_target: undefined, status: undefined,
  }));
  const peak = Math.max(...days.map(point => Math.max(point.consumed_calories ?? 0, point.calorie_target ?? 0)));
  const ceiling = Math.max(1, Math.ceil(peak / 400)) * 400;
  const dayNumber = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });

  // nnkienn: dùng cùng đơn vị và nhãn thiếu dữ liệu trong bảng và chú giải
  function calories(value?: number | null) {
    return value == null ? copy.noValue : `${number.format(value)} ${t.plan.calorieUnit}`;
  }

  return <section className="panel flow fit-calories">
    <h2>{copy.caloriesByDay}</h2>
    <div className="fit-calorie-plot" role="group" aria-label={copy.caloriesByDay}>
      {[4, 3, 2, 1, 0].map(tick => <span className="fit-calorie-grid" key={tick} aria-hidden="true"
        style={{ bottom: `${tick * 25}%` }}>{number.format(ceiling * tick / 4)}</span>)}
      {days.map((point, index) => {
        const { day, status, consumed_calories, calorie_target } = point;
        const label = status ? nutritionDayLabel(point, t, locale) : formatPlanDate(day, locale);
        const intake = `${copy.intake}: ${calories(consumed_calories)}`;
        const goal = `${t.dashboard.calorieGoal}: ${calories(calorie_target)}`;
        return <div className="fit-calorie-point" key={day} tabIndex={0} role="img"
          aria-label={[label, intake, ...(nutrition ? [goal] : [])].join(", ")}>
          <span className="fit-calorie-column" aria-hidden="true">
            <span className="fit-calorie-bar" data-status={status}
              style={{ height: consumed_calories == null ? undefined : `${consumed_calories / ceiling * 100}%` }} />
            {calorie_target != null && <span className="fit-calorie-target" style={{ bottom: `${calorie_target / ceiling * 100}%` }} />}
            {(days.length <= 7 || index % 6 === 0) && <small>{dayNumber.format(new Date(day))}</small>}
          </span>
          <span className="fit-calorie-tip" aria-hidden="true">
            <strong>{label}</strong><span>{intake}</span>{nutrition && <span>{goal}</span>}
          </span>
        </div>;
      })}
    </div>
    {nutrition && <ul className="fit-calorie-legend">
      {statuses.map(status => <li key={status}><i data-status={status} />{t.nutrition[status]}</li>)}
      <li><i className="fit-calorie-target" />{t.dashboard.calorieGoal}</li>
    </ul>}
    <details>
      <summary>{copy.showTable}</summary>
      <table aria-label={copy.caloriesByDay}>
        <thead><tr><th scope="col">{copy.date}</th><th scope="col">{copy.intake}</th>
          <th scope="col">{t.dashboard.calorieGoal}</th><th scope="col">{copy.status}</th></tr></thead>
        <tbody>{days.map(point => <tr key={point.day}>
          <th scope="row">{formatPlanDate(point.day, locale)}</th>
          <td>{calories(point.consumed_calories)}</td><td>{calories(point.calorie_target)}</td>
          <td>{point.status ? t.nutrition[point.status] : copy.noValue}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </section>;
}
