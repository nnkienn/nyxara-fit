import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { components } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";

type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];

// nnkienn: số chạy từ giá trị đang hiện tới giá trị mới cùng nhịp với vòng calo
function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown, setShown] = useState(0);
  const current = useRef(0);
  useLayoutEffect(() => {
    const from = current.current;
    if (from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = value;
      setShown(value);
      return;
    }
    const begin = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, (now - begin) / 900);
      current.current = progress < 1 ? from + (value - from) * (1 - (1 - progress) ** 3) : value;
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return format(shown === value ? value : Math.round(shown));
}

// nnkienn: dùng chung vòng calo, macro và khung tải giữa Hôm nay và Dinh dưỡng
export function NutritionSummary({ title, meals, loading, children, compact }: {
  title: string; meals?: MealDay; loading?: boolean; children?: ReactNode; compact?: boolean;
}) {
  const { t, locale } = useFitCopy();
  const id = useId();
  const number = new Intl.NumberFormat(locale);
  const daily = meals && "calorie_target" in meals ? meals : undefined;
  const macros = [
    ["protein_g", t.plan.protein, "protein"],
    ["carb_g", t.plan.carbs, "carbs"],
    ["fat_g", t.plan.fat, "fat"],
  ] as const;
  return <section className="fit-energy-card" data-compact={compact} aria-labelledby={id}>
    <h2 id={id} className={compact ? "sr-only" : undefined}>{title}</h2>
    {meals && <>
      <div className="fit-energy-row">
        <dl className="fit-energy-main" data-goal={!!daily && daily.calorie_target > 0} data-over={!!daily && daily.remaining_calories < 0} style={{
          "--energy-fill": daily && daily.calorie_target > 0 ? Math.min(1, meals.consumed_calories / daily.calorie_target) : 0,
        } as CSSProperties}>
          <dt>{compact && `${t.plan.calorieUnit} `}{daily ? daily.remaining_calories < 0
            ? compact ? t.journal.overCaloriesSmall : t.journal.overCalories
            : compact ? t.journal.remainingSmall : t.journal.remaining
            : compact ? t.journal.consumedSmall : t.journal.consumed}</dt>
          <dd><CountUp value={daily ? Math.abs(daily.remaining_calories) : meals.consumed_calories} format={number.format} />{!compact && <> <small>{t.plan.calorieUnit}</small></>}</dd>
        </dl>
        {daily && <dl className="fit-energy-values">
          <div><dt>{t.journal.consumed}</dt><dd><CountUp value={meals.consumed_calories} format={number.format} /> <small>{t.plan.calorieUnit}</small></dd></div>
          <div><dt>{t.dashboard.calorieGoal}</dt><dd>{number.format(daily.calorie_target)} <small>{t.plan.calorieUnit}</small></dd></div>
        </dl>}
      </div>
      <dl className="fit-energy-macros">
        {macros.map(([key, label, metric]) => {
          const amount = meals.consumed_macros[key];
          const goal = daily?.macro_targets[key];
          return <div key={key}>
            <dt>{label}</dt>
            <dd>
              <span>
                {amount == null ? <><span aria-hidden="true">—</span><span className="sr-only">{t.journal.noValue}</span></> : <CountUp value={amount} format={number.format} />}
                {goal != null && <>{compact ? "/" : " / "}{number.format(goal)}</>}
                {(amount != null || goal != null) && <small>&nbsp;{t.plan.gram}</small>}
              </span>
              {amount != null && goal != null && goal > 0 && <meter className="fit-metric-meter" data-metric={metric}
                aria-hidden="true" min={0} max={goal} value={amount} />}
            </dd>
          </div>;
        })}
      </dl>
    </>}
    {loading && <div className="fit-energy-skeleton" role="status">
      <span className="sr-only">{t.loading}</span><span /><span /><span />
    </div>}
    {children}
  </section>;
}
