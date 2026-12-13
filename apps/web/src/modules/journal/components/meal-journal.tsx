"use client";

import Image from "next/image";
import { NavIcon,Notice } from "@/components/layout/shell";
import { mealTypes,type MealType } from "../use-meal-actions";
import { NutritionSummary } from "../components/nutrition-summary";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

import { useMealJournal,pageSize } from "../hooks/use-meal-journal";
import { SaveMealRecipe } from "./recipes";
import { MealComposer } from "./meal-composer";
import { mealItemNutrition, servingText } from "@nyxara-fit/shared";
import { PortionField } from "./portion-field";

// nnkienn: tìm món, đọc bản nháp được tính sẵn và xác nhận trước khi cộng vào ngày
export function MealJournal({ day, today, targetVersion, onLockChange, onChange }: {
  day: string; today: boolean; targetVersion: number; onLockChange: (state: "busy" | "draft" | undefined) => void;
  onChange: () => void;
}) {

  const model = useMealJournal({ day, today, targetVersion, onLockChange, onChange });
  const {
    daily, history, t, copy, loadError, load, busy, openComposer, error, message, undoable, undo, draft, rescue,
    number, macroGrams, rescueError, time, editing, savePortions, setEditing, remove, offset,
    rescueIndex, setRescueIndex, dismissRescue, repeat, locale,
    setOffset, confirmation,
  } = model;

  const choices = rescue?.suggestions ?? [];
  const suggested = rescue?.show && rescue.day === day ? choices[rescueIndex % choices.length] : undefined;
  const log = daily ?? history;
  const gram = t.plan.gram;
  const groups = new Map(log?.groups.map(group => [group.meal_type ?? null, group]));
  const sections: (MealType | null)[] = groups.has(null) ? [...mealTypes, null] : [...mealTypes];
  return <>
    <NutritionSummary title={copy.summary} meals={log} compact loading={!log && !loadError}>
      {loadError && <div className="flow"><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></div>}
    </NutritionSummary>
    <section className="fit-nutrition-meals" id="meal-entry" tabIndex={-1} aria-labelledby="meals-title">
    <header className="fit-nutrition-section-heading">
      <h2 id="meals-title">{copy.meals}</h2>
      <button type="button" className="text-button fit-nutrition-action" data-entry-open aria-haspopup="dialog" disabled={busy}
        onClick={() => openComposer()}>
        <NavIcon name="plus" /> {copy.logMeal}
      </button>
    </header>

    <MealComposer model={model} />

    {busy && <Notice>{copy.working}</Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {(message || undoable) && <div className="actions">{message && <Notice>{message}</Notice>}
      {undoable && <SaveMealRecipe key={undoable.id} meal={undoable} />}
      {undoable && <button type="button" className="secondary" disabled={busy} onClick={() => undo(undoable)}>{copy.undo}</button>}
    </div>}
    {log?.total === 0 && <div className="fit-meal-empty">
      <Image src={fitMascot} alt="" sizes="72px" />
      <div className="fit-meal-empty-copy">
        <p><strong>{copy.mealsEmpty}</strong></p>
        <button type="button" className="secondary" aria-haspopup="dialog" disabled={busy || !!draft}
          onClick={() => openComposer()}>{copy.logMeal}</button>
      </div>
    </div>}
    {/* nnkienn: gợi ý món vừa phần còn lại, bấm để đi qua bước xem trước như ghi bữa thường */}
    {suggested && rescue?.window && <section className="panel flow" aria-labelledby="rescue-title">
      <h3 id="rescue-title">{t.nutrition.rescue}</h3>
      <strong>{suggested.name_vi}</strong>
      <p>{servingText(suggested.serving, t, locale)}</p>
      <div className="actions">
        <button className="button" type="button" disabled={busy || !!draft}
          onClick={() => openComposer(rescue.window?.meal_type, { id: suggested.dish_id, serving: suggested.serving })}>{t.nutrition.dishDetails}</button>
        {choices.length > 1 && <button className="secondary" type="button" disabled={busy || !!draft}
          onClick={() => setRescueIndex(index => (index + 1) % choices.length)}>{t.nutrition.otherDish}</button>}
        <button className="secondary" type="button" disabled={busy || !!draft} onClick={dismissRescue}>{t.nutrition.hideToday}</button>
      </div>
    </section>}
    {rescueError && <Notice status="alert">{rescueError}</Notice>}
    {/* nnkienn: bốn nhóm bữa luôn hiện để ghi nhanh, tổng nhóm lấy từ backend trên cả ngày */}
    {log && sections.map(type => {
      const group = groups.get(type);
      const name = type ? copy.mealTypes[type] : copy.unclassifiedMeals;
      const meals = log.meals.filter(meal => (meal.meal_type ?? null) === type);
      return <section className="fit-meal-group" data-type={type ?? "none"} key={type ?? "none"} aria-label={name}>
        <header className="fit-meal-group-heading">
          <h3>{name}</h3>
          {group && <span className="fit-meal-group-total">{number.format(group.calories)} {t.plan.calorieUnit}</span>}
          {type && <button type="button" className="icon-button fit-meal-group-add" aria-haspopup="dialog" disabled={busy}
            aria-label={copy.logMealType.replace("{meal}", name.toLowerCase())} onClick={() => openComposer(type)}><NavIcon name="plus" /></button>}
        </header>
        {meals.length > 0 && <ul className="fit-meal-history">
          {meals.map(meal => <li className="fit-nutrition-card" key={meal.id}><details>
        <summary className="fit-meal-heading">
          <span className="fit-meal-icon"><NavIcon name="plate" /></span>
          <span className="fit-meal-description">
            <strong>{meal.items.map(item => item.food.name).join(", ") || copy.meals}</strong>
            <span className="fit-meal-meta"><time dateTime={meal.created_at}>{time.format(new Date(meal.created_at))}</time>
              {meal.items.length === 1 && <span>{number.format(meal.items[0].amount)} {copy.units[meal.items[0].food.unit]}</span>}
            </span>
            <span className="fit-meal-macros">
              {([
                ["protein_g", "protein", t.plan.protein, t.plan.protein],
                ["carb_g", "carbs", t.plan.carbs, copy.carbsShort],
                ["fat_g", "fat", t.plan.fat, copy.fatShort],
              ] as const).map(([key, metric, label, shortLabel]) => {
                const amount = meal.macros?.[key];
                return amount == null ? null : <span key={key} data-metric={metric}>
                  <span aria-hidden="true">{shortLabel}</span><span className="sr-only">{label}</span> {macroGrams.format(amount)}&nbsp;{gram}
                </span>;
              })}
            </span>
          </span>
          <span className="fit-meal-calories"><strong>{number.format(meal.calories)}</strong><small>{t.plan.calorieUnit}</small></span><NavIcon name="chevronDown" />
        </summary>
        <div className="flow fit-meal-detail">
        {editing?.id === meal.id ? <form className="flow" onSubmit={event => savePortions(event, meal)}>
          {meal.items.map((item, index) => <PortionField key={index} label={`${item.food.name} (${copy.units[item.food.unit]})`}
            unit={copy.units[item.food.unit]} base={item.amount} initial={item.amount} disabled={busy} />)}
          <div className="actions">
            <button className="button" disabled={busy}>{copy.save}</button>
            <button className="secondary" type="button" onClick={() => setEditing(undefined)} disabled={busy}>{copy.cancel}</button>
          </div>
        </form> : <>
          <ul className="fit-nutrition-log">{meal.items.map((item, index) => {
            const nutrition = mealItemNutrition(item, t, locale);
            return <li key={index}>
              <span>{item.food.name} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</span>
              <span>{number.format(item.amount)} {copy.units[item.food.unit]}, {nutrition.energy}</span>
            </li>;
          })}</ul>
          {undoable?.id !== meal.id && <SaveMealRecipe meal={meal} />}
          <div className="actions">
            <button className="secondary" disabled={busy} onClick={() => model.toggleFavorite(meal)}>
              {meal.is_favorite ? t.nutrition.removeFavorite : t.nutrition.addFavorite}
            </button>
            <button className="secondary" onClick={() => repeat(meal)} disabled={busy || !!draft}>{t.nutrition.repeat}</button>
            <button className="secondary" onClick={() => setEditing(meal)} disabled={busy}>{copy.edit}</button>
            <button className="danger-button" onClick={() => remove(meal)} disabled={busy}>{copy.remove}</button>
          </div>
        </>}
        </div>
      </details></li>)}
        </ul>}
      </section>;
    })}
    {log && (offset > 0 || offset + log.meals.length < log.total) && <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => setOffset(current => current - pageSize)} disabled={busy}>{t.back}</button>}
      {offset + pageSize < log.total && <button className="secondary" onClick={() => setOffset(current => current + pageSize)} disabled={busy}>{copy.more}</button>}
    </div>}
    </section>
    {confirmation}
    {model.mealConfirmation}
  </>;
}
