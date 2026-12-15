import { useId, type CSSProperties, type ReactNode } from "react";
import type { components } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";

type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];

// nnkienn: cùng vòng tiến độ cho dinh dưỡng và vận động
export function ProgressRing({ fraction }: { fraction: number }) {
  const id = useId();
  return <svg className="fit-energy-ring" viewBox="0 0 132 132" aria-hidden="true">
    <defs><linearGradient id={id + "-energy"} x1="0%" y1="100%" x2="100%" y2="0%">
      <stop className="fit-energy-from" offset="0%" /><stop className="fit-energy-to" offset="100%" />
    </linearGradient></defs>
    <circle className="fit-energy-track" cx="66" cy="66" r="56" />
    <circle className="fit-energy-fill" cx="66" cy="66" r="56" pathLength="1" stroke={`url(#${id}-energy)`}
      strokeDasharray="1" strokeDashoffset={1 - Math.min(1, fraction)} />
  </svg>;
}

// nnkienn: dùng chung vòng calo, macro và khung tải giữa Hôm nay và Dinh dưỡng
export function NutritionSummary({ title, meals, loading, children, compact }: {
  title: string; meals?: MealDay; loading?: boolean; children?: ReactNode; compact?: boolean;
}) {
  const { t, locale } = useFitCopy();
  const id = useId();
  const number = new Intl.NumberFormat(locale);
  const macroGrams = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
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
        <dl className="fit-energy-main" data-goal={!!daily && daily.calorie_target > 0} data-over={!!daily && daily.remaining_calories < 0}>
          <dt>{compact && `${t.plan.calorieUnit} `}{daily ? daily.remaining_calories < 0
            ? compact ? t.journal.overCaloriesSmall : t.journal.overCalories
            : compact ? t.journal.remainingSmall : t.journal.remaining
            : compact ? t.journal.consumedSmall : t.journal.consumed}</dt>
          <dd>
            {daily && daily.calorie_target > 0 && <ProgressRing fraction={meals.consumed_calories / daily.calorie_target} />}
            {number.format(daily ? Math.abs(daily.remaining_calories) : meals.consumed_calories)}
            {!compact && <> <small>{t.plan.calorieUnit}</small></>}
          </dd>
        </dl>
        {daily && <dl className="fit-energy-values">
          <div><dt>{t.journal.consumed}</dt><dd>{number.format(meals.consumed_calories)} <small>{t.plan.calorieUnit}</small></dd></div>
          <div><dt>{t.nutrition.expended}</dt><dd>{number.format(daily.expended_calories)} <small>{t.plan.calorieUnit}</small></dd></div>
        </dl>}
      </div>
      {daily?.has_workout && daily.protein_shortfall_g != null && <p className="muted">
        {t.nutrition.proteinShortfall.replace("{amount}", number.format(daily.protein_shortfall_g))}
      </p>}
      <dl className="fit-energy-macros">
        {macros.map(([key, label, metric]) => {
          const amount = meals.consumed_macros[key];
          const goal = daily?.macro_targets[key];
          return <div key={key}>
            <dt>{label}</dt>
            <dd>
              <span>
                {amount == null ? <><span aria-hidden="true">—</span><span className="sr-only">{t.journal.noValue}</span></> : <strong>{macroGrams.format(amount)}</strong>}
                {goal != null && <>{compact ? "/" : " / "}{number.format(goal)}</>}
                {(amount != null || goal != null) && <small>&nbsp;{t.plan.gram}</small>}
              </span>
              {amount != null && goal != null && goal > 0 && <span className="fit-metric-meter" data-metric={metric}
                aria-hidden="true" style={{ "--metric-fill": Math.min(1, amount / goal) } as CSSProperties} />}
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
