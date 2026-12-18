import { useId, type CSSProperties, type ReactNode } from "react";
import type { MealDay } from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { useFitCopy } from "@/i18n/copy";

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
  const daily = meals && "calorie_target" in meals ? meals : undefined;
  const hasGoal = Boolean(daily && (daily.has_calorie_goal ?? daily.calorie_target > 0));
  const isOver = Boolean(daily?.is_over_target);
  const macros = [
    ["protein_g", t.plan.protein, "protein"],
    ["carb_g", t.plan.carbs, "carbs"],
    ["fat_g", t.plan.fat, "fat"],
  ] as const;

  return <section className="fit-energy-card" data-compact={compact} aria-labelledby={id}>
    <h2 id={id} className={compact ? "sr-only" : undefined}>{title}</h2>
    {meals && <>
      {hasGoal && daily ? <div className="fit-energy-row">
        <dl className="fit-energy-main" data-goal="true" data-over={isOver}>
          <dt>{compact && `${t.plan.calorieUnit} `}{isOver
            ? compact ? t.journal.overCaloriesSmall : t.journal.overCalories
            : compact ? t.journal.remainingSmall : t.journal.remaining}</dt>
          <dd>
            <ProgressRing fraction={daily.calorie_progress ?? 0} />
            <AnimatedNumber value={Math.abs(daily.remaining_calories)} locale={locale} />
            {!compact && <> <small>{t.plan.calorieUnit}</small></>}
          </dd>
        </dl>
        <dl className="fit-energy-values">
          <div className="fit-energy-stat">
            <dt><span className="fit-energy-stat-dot" data-tone="primary" aria-hidden="true" />{t.journal.consumed}</dt>
            <dd><AnimatedNumber value={meals.consumed_calories} locale={locale} /> <small>{t.plan.calorieUnit}</small></dd>
          </div>
          <div className="fit-energy-stat">
            {/* nnkienn: đặt mục tiêu calo cạnh Đã ăn thay cho TDEE nền dễ nhầm với calo tập */}
            <dt><span className="fit-energy-stat-dot" data-tone="water" aria-hidden="true" />{t.dashboard.calorieGoal}</dt>
            <dd><AnimatedNumber value={daily.calorie_target} locale={locale} /> <small>{t.plan.calorieUnit}</small></dd>
          </div>
        </dl>
      </div> : <div className="fit-energy-consumed">
        <span className="fit-energy-badge" aria-hidden="true"><NavIcon name="flame" /></span>
        <dl className="fit-energy-consumed-copy">
          <dt>{t.journal.consumed}</dt>
          <dd>
            <strong><AnimatedNumber value={meals.consumed_calories} locale={locale} /></strong>
            <small>{t.plan.calorieUnit}</small>
          </dd>
        </dl>
      </div>}

      <dl className="fit-energy-macros">
        {macros.map(([key, label, metric]) => {
          const amount = meals.consumed_macros[key];
          const goal = daily?.macro_targets[key];
          const fill = amount == null ? undefined : meals.macro_progress?.[key];
          return <div className="fit-macro-tile" data-metric={metric} key={key}>
            <dt><i aria-hidden="true" />{label}</dt>
            <dd>
              <span className="fit-macro-num">
                {amount == null ? <><span aria-hidden="true">—</span><span className="sr-only">{t.journal.noValue}</span></>
                  : <strong><AnimatedNumber value={amount} locale={locale} /></strong>}
                {goal != null && <span className="fit-macro-goal"> / {number.format(goal)}</span>}
                {(amount != null || goal != null) && <small>&nbsp;{t.plan.gram}</small>}
              </span>
              {fill != null && <span className="fit-metric-meter" data-metric={metric}
                aria-hidden="true" style={{ "--metric-fill": fill } as CSSProperties} />}
            </dd>
          </div>;
        })}
      </dl>

      {meals.goal_paused && <p className="fit-energy-notice" role="status">
        <NavIcon name="weight" />
        <span>{t.nutrition.goalPaused}</span>
      </p>}
      {daily?.show_protein_shortfall && daily.protein_shortfall_g != null && <p className="fit-energy-notice">
        <NavIcon name="flame" />
        <span>{t.nutrition.proteinShortfall.replace("{amount}", number.format(daily.protein_shortfall_g))}</span>
      </p>}
    </>}
    {loading && <div className="fit-energy-skeleton" role="status">
      <span className="sr-only">{t.loading}</span><span /><span /><span />
    </div>}
    {children}
  </section>;
}
