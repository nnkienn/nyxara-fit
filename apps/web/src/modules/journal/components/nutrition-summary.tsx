import { useId, type CSSProperties, type ReactNode } from "react";
import type { components } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";

type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];

// nnkienn: dùng chung vòng calo, macro và khung tải giữa Hôm nay và Dinh dưỡng
export function NutritionSummary({ title, meals, loading, children }: {
  title: string; meals?: MealDay; loading?: boolean; children?: ReactNode;
}) {
  const { t, locale } = useFitCopy();
  const id = useId();
  const number = new Intl.NumberFormat(locale);
  const daily = meals && "calorie_target" in meals ? meals : undefined;
  const macros = [["protein_g", t.plan.protein], ["carb_g", t.plan.carbs], ["fat_g", t.plan.fat]] as const;
  return <section className="fit-energy-card" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    {meals && <>
      <div className="fit-energy-row">
        <dl className="fit-energy-main" data-goal={!!daily && daily.calorie_target > 0} style={{
          "--energy-fill": daily && daily.calorie_target > 0 ? Math.min(1, meals.consumed_calories / daily.calorie_target) : 0,
        } as CSSProperties}>
          <dt>{daily ? daily.remaining_calories < 0 ? t.journal.overCalories : t.journal.remaining : t.journal.consumed}</dt>
          <dd>{number.format(daily ? Math.abs(daily.remaining_calories) : meals.consumed_calories)} <small>{t.plan.calorieUnit}</small></dd>
        </dl>
        {daily && <dl className="fit-energy-values">
          <div><dt>{t.journal.consumed}</dt><dd>{number.format(meals.consumed_calories)} <small>{t.plan.calorieUnit}</small></dd></div>
          <div><dt>{t.dashboard.calorieGoal}</dt><dd>{number.format(daily.calorie_target)} <small>{t.plan.calorieUnit}</small></dd></div>
        </dl>}
      </div>
      <dl className="fit-energy-macros">
        {macros.map(([key, label]) => {
          const amount = meals.consumed_macros[key];
          const goal = daily?.macro_targets[key];
          return <div key={key}>
            <dt>{label}</dt>
            <dd>
              <span>
                {amount == null ? <><span aria-hidden="true">—</span><span className="sr-only">{t.journal.noValue}</span></> : number.format(amount)}
                {goal != null && <> / {number.format(goal)}</>}
                {(amount != null || goal != null) && <small>&nbsp;{t.plan.gram}</small>}
              </span>
              {amount != null && goal != null && goal > 0 && <meter aria-hidden="true" min={0} max={goal} value={amount} />}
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
