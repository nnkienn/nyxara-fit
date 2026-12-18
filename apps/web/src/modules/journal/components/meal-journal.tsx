"use client";

import { useEffect, useState } from "react";
import { mealArt, mealItemNutrition, type components } from "@nyxara-fit/shared";
import { NavIcon, Notice } from "@/components/layout/shell";
import type { MealType } from "../use-meal-actions";
import { NutritionSummary } from "../components/nutrition-summary";

import { useMealJournal, pageSize } from "../hooks/use-meal-journal";
import { SaveMealRecipe } from "./recipes";
import { MealComposer } from "./meal-composer";
import { PortionField } from "./portion-field";

// nnkienn: minh họa nhỏ cho từng khung bữa từ bộ tranh dùng chung của dự án
function MealSlotArt({ type }: { type: MealType | null }) {
  return <span className="fit-meal-art" aria-hidden="true">
    {type ? <svg viewBox="0 0 64 58">
      {mealArt[type].map(([fill, d]) => <path key={d} fill={fill} d={d} />)}
    </svg> : <NavIcon name="plate" />}
  </span>;
}

// nnkienn: tìm món, hiển thị nhóm bữa trực tiếp từ log.meal_slots do backend dựng sẵn
export function MealJournal({ day, today, targetVersion, onLockChange, onChange, onNutritionStatus }: {
  day: string; today: boolean; targetVersion: number; onLockChange: (state: "busy" | "draft" | undefined) => void;
  onChange: () => void;
  onNutritionStatus?: (status: components["schemas"]["NutritionDay"]["status"] | null | undefined) => void;
}) {
  const model = useMealJournal({ day, today, targetVersion, onLockChange, onChange });
  const {
    daily, history, t, copy, loadError, load, busy, openComposer, error, message, undoable, undo, draft, rescue,
    number, macroGrams, rescueError, time, editing, savePortions, setEditing, remove, offset,
    rescueIndex, setRescueIndex, dismissRescue, repeat, locale,
    setOffset, confirmation,
  } = model;
  const [openMealId, setOpenMealId] = useState<string>();
  const [expandedSlots, setExpandedSlots] = useState<Record<string, boolean>>({});
  const mealPreviewLimit = 3;

  const choices = rescue?.suggestions ?? [];
  const suggested = rescue?.show && rescue.day === day ? choices[rescueIndex % choices.length] : undefined;
  const log = daily ?? history;
  const gram = t.plan.gram;
  const slots = log?.meal_slots ?? [];

  useEffect(() => {
    onNutritionStatus?.(log?.nutrition_status ?? null);
  }, [log?.nutrition_status, onNutritionStatus]);

  return <>
    <NutritionSummary title={copy.summary} meals={log} compact loading={!log && !loadError}>
      {loadError && <div className="flow"><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></div>}
    </NutritionSummary>
    <section className="fit-nutrition-card fit-nutrition-meals" id="meal-entry" tabIndex={-1} aria-labelledby="meals-title">
      <header className="fit-nutrition-section-heading fit-meals-head">
        <div className="fit-meals-title-group">
          <h2 id="meals-title">{copy.meals}</h2>
          {log && log.total > 0 && <span className="fit-meals-count">{number.format(log.total)}</span>}
        </div>
        <button type="button" className="fit-meals-add-btn" data-entry-open aria-haspopup="dialog" disabled={busy}
          onClick={() => openComposer()}>
          <NavIcon name="plus" /><span>{copy.logMeal}</span>
        </button>
      </header>

      <MealComposer model={model} />

      {busy && <Notice>{copy.working}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {(message || undoable) && <div className="actions">{message && <Notice>{message}</Notice>}
        {undoable && <SaveMealRecipe key={undoable.id} meal={undoable} />}
        {undoable && <button type="button" className="secondary" disabled={busy} onClick={() => undo(undoable)}>{copy.undo}</button>}
      </div>}

      {log?.total === 0 && <p className="fit-meal-empty-note">{copy.mealsEmpty}</p>}

      {/* nnkienn: gợi ý món vừa phần còn lại, gom gọn kcal + macro và 1 hàng nút rõ vai trò */}
      {suggested && rescue?.window && (() => {
        const { serving } = suggested;
        const unitLabel = serving.unit ? serving.unit.charAt(0).toUpperCase() + serving.unit.slice(1) : "";
        const portionLine = `${unitLabel ? `${unitLabel} ` : ""}${t.nutrition.sizes[serving.size]} · ${number.format(serving.item.amount)} ${gram}`;
        const rescueMacros = ([
          ["protein_g", "protein", t.plan.protein, t.plan.protein],
          ["carb_g", "carbs", t.plan.carbs, copy.carbsShort],
          ["fat_g", "fat", t.plan.fat, copy.fatShort],
        ] as const).filter(([key]) => serving.item.macros?.[key] != null);

        return <section className="fit-meal-rescue" aria-labelledby="rescue-title">
          <div className="fit-meal-rescue-top">
            <span className="fit-meal-rescue-tag" id="rescue-title">
              {t.nutrition.rescue} · {copy.mealTypes[rescue.window.meal_type]}
            </span>
            <button type="button" className="fit-meal-rescue-dismiss" disabled={busy || !!draft}
              aria-label={t.nutrition.hideToday} title={t.nutrition.hideToday} onClick={dismissRescue}>
              <NavIcon name="close" />
            </button>
          </div>
          <div className="fit-meal-rescue-main">
            <div className="fit-meal-rescue-info">
              <strong>{suggested.name_vi}</strong>
              <small>{portionLine}</small>
            </div>
            <span className="fit-meal-rescue-kcal">
              <strong>{number.format(serving.item.calories)}</strong>
              <small>{t.plan.calorieUnit}</small>
            </span>
          </div>
          {rescueMacros.length > 0 && <div className="fit-meal-macros">
            {rescueMacros.map(([key, metric, label, shortLabel]) => {
              const amount = serving.item.macros?.[key];
              return amount == null ? null : <span key={key} data-metric={metric}>
                <i aria-hidden="true" /><span aria-hidden="true">{shortLabel}</span><span className="sr-only">{label}</span> {macroGrams.format(amount)}&nbsp;{gram}
              </span>;
            })}
          </div>}
          <div className="fit-meal-rescue-actions">
            <button className="button" type="button" disabled={busy || !!draft}
              onClick={() => openComposer(rescue.window?.meal_type, { id: suggested.dish_id, serving })}>
              {t.nutrition.dishDetails}
            </button>
            {choices.length > 1 && <button className="fit-meal-rescue-next" type="button" disabled={busy || !!draft}
              onClick={() => setRescueIndex(index => (index + 1) % choices.length)}>
              {t.nutrition.otherDish}
            </button>}
          </div>
        </section>;
      })()}
      {rescueError && <Notice status="alert">{rescueError}</Notice>}

      {/* nnkienn: các nhóm bữa dựng sẵn từ log.meal_slots, chạm thẳng vào thẻ trống để ghi nhanh */}
      {log && <div className="fit-meal-groups">
        {slots.map(slot => {
          const type = slot.meal_type;
          const name = type ? copy.mealTypes[type] : copy.unclassifiedMeals;
          const meals = slot.meals;
          const logPrompt = copy.logMealType.replace("{meal}", name.toLowerCase());

          if (meals.length === 0 && type) {
            return <button key={type} type="button" className="fit-meal-slot-empty" data-type={type}
              aria-haspopup="dialog" disabled={busy} onClick={() => openComposer(type)}>
              <MealSlotArt type={type} />
              <span className="fit-meal-slot-copy">
                <strong>{name}</strong>
                <small>{logPrompt}</small>
              </span>
              <span className="fit-meal-slot-plus" aria-hidden="true"><NavIcon name="plus" /></span>
            </button>;
          }

          const slotKey = type ?? "none";
          const slotExpanded = !!expandedSlots[slotKey];
          const hiddenCount = Math.max(0, meals.length - mealPreviewLimit);
          const visibleMeals = slotExpanded || hiddenCount === 0 ? meals : meals.slice(0, mealPreviewLimit);
          return <section className="fit-meal-group" data-type={slotKey} data-filled="" key={slotKey} aria-label={name}>
            <header className="fit-meal-group-heading">
              <MealSlotArt type={type} />
              <div className="fit-meal-group-info">
                <h3>{name}</h3>
                {slot.count > 0 && <span className="fit-meal-group-total">
                  <strong>{number.format(slot.calories)}</strong> <small>{t.plan.calorieUnit}</small>
                </span>}
              </div>
              {type && <button type="button" className="icon-button fit-meal-group-add" aria-haspopup="dialog" disabled={busy}
                aria-label={logPrompt} onClick={() => openComposer(type)}><NavIcon name="plus" /></button>}
            </header>
            {meals.length > 0 && <ul className="fit-meal-history">
              {visibleMeals.map(meal => {
                const isOpen = openMealId === meal.id || editing?.id === meal.id;
                const mealTitle = meal.items.map(item => item.food.name).join(", ") || copy.meals;
                const single = meal.items.length === 1 ? meal.items[0] : undefined;
                const singleInfo = single ? mealItemNutrition(single, t, locale) : undefined;
                const singleRange = single?.estimate_error?.min_kcal != null
                  && single.estimate_error?.max_kcal != null
                  && single.estimate_error.min_kcal !== single.estimate_error.max_kcal;
                return <li className="fit-meal-item" data-open={isOpen || undefined} key={meal.id}>
                  <button type="button" className="fit-meal-heading" aria-expanded={isOpen}
                    onClick={() => {
                      if (editing?.id === meal.id) return;
                      setOpenMealId(current => current === meal.id ? undefined : meal.id);
                    }}>
                    <span className="fit-meal-description">
                      <strong>
                        {mealTitle}
                        {meal.is_favorite && <span className="fit-meal-fav-dot" aria-hidden="true"><NavIcon name="heart" /></span>}
                      </strong>
                      <span className="fit-meal-meta">
                        <time dateTime={meal.created_at}>{time.format(new Date(meal.created_at))}</time>
                        {single && <span>· {number.format(single.amount)} {copy.units[single.food.unit]}</span>}
                        {single && singleInfo && <span>· {single.food.recipe_id ? t.recipes.title : singleInfo.source}</span>}
                      </span>
                      <span className="fit-meal-macros">
                        {([
                          ["protein_g", "protein", t.plan.protein, t.plan.protein],
                          ["carb_g", "carbs", t.plan.carbs, copy.carbsShort],
                          ["fat_g", "fat", t.plan.fat, copy.fatShort],
                        ] as const).map(([key, metric, label, shortLabel]) => {
                          const amount = meal.macros?.[key];
                          return amount == null ? null : <span key={key} data-metric={metric}>
                            <i aria-hidden="true" /><span aria-hidden="true">{shortLabel}</span><span className="sr-only">{label}</span> {macroGrams.format(amount)}&nbsp;{gram}
                          </span>;
                        })}
                      </span>
                    </span>
                    <span className="fit-meal-calories">
                      <strong>{number.format(meal.calories)}</strong>
                      <small>{t.plan.calorieUnit}</small>
                    </span>
                    <span className="fit-meal-chevron" aria-hidden="true"><NavIcon name="chevronDown" /></span>
                  </button>
                  {isOpen && <div className="fit-meal-detail">
                    {editing?.id === meal.id ? <form className="flow fit-meal-edit-form" onSubmit={event => savePortions(event, meal)}>
                      {meal.items.map((item, index) => <PortionField key={index} label={`${item.food.name} (${copy.units[item.food.unit]})`}
                        unit={copy.units[item.food.unit]} base={item.amount} initial={item.amount} disabled={busy} />)}
                      <div className="actions">
                        <button className="button" disabled={busy}>{copy.save}</button>
                        <button className="secondary" type="button" onClick={() => setEditing(undefined)} disabled={busy}>{copy.cancel}</button>
                      </div>
                    </form> : <>
                      {single && singleRange && singleInfo && <p className="fit-meal-range">{singleInfo.energy}</p>}
                      {!single && <ul className="fit-meal-breakdown">{meal.items.map((item, index) => {
                        const nutrition = mealItemNutrition(item, t, locale);
                        return <li className="fit-meal-breakdown-row" key={index}>
                          <span className="fit-meal-breakdown-info">
                            <strong>{item.food.name}</strong>
                            <small>{number.format(item.amount)} {copy.units[item.food.unit]} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</small>
                          </span>
                          <strong className="fit-meal-breakdown-kcal">{nutrition.energy}</strong>
                        </li>;
                      })}</ul>}
                      {undoable?.id !== meal.id && <SaveMealRecipe meal={meal} />}
                      <div className="fit-meal-toolbar">
                        <button type="button" className="fit-meal-repeat-btn" onClick={() => repeat(meal)} disabled={busy || !!draft}>
                          <NavIcon name="history" /><span>{t.nutrition.repeat}</span>
                        </button>
                        <div className="fit-meal-toolbar-icons">
                          <button type="button" className="fit-meal-icon-btn fit-meal-fav-btn"
                            data-active={meal.is_favorite || undefined} aria-pressed={meal.is_favorite}
                            aria-label={meal.is_favorite ? t.nutrition.removeFavorite : t.nutrition.addFavorite}
                            title={meal.is_favorite ? t.nutrition.removeFavorite : t.nutrition.addFavorite}
                            disabled={busy} onClick={() => model.toggleFavorite(meal)}>
                            <NavIcon name="heart" />
                          </button>
                          <button type="button" className="fit-meal-icon-btn"
                            aria-label={copy.edit} title={copy.edit}
                            disabled={busy} onClick={() => setEditing(meal)}>
                            <NavIcon name="edit" />
                          </button>
                          <button type="button" className="fit-meal-icon-btn fit-meal-del-btn"
                            aria-label={copy.remove} title={copy.remove}
                            disabled={busy} onClick={() => remove(meal)}>
                            <NavIcon name="trash" />
                          </button>
                        </div>
                      </div>
                    </>}
                  </div>}
                </li>;
              })}
            </ul>}
            {hiddenCount > 0 && <button type="button" className="fit-list-toggle" aria-expanded={slotExpanded}
              onClick={() => setExpandedSlots(prev => ({ ...prev, [slotKey]: !prev[slotKey] }))}>
              <span>{slotExpanded ? copy.showLess : copy.moreMeals.replace("{count}", number.format(hiddenCount))}</span>
              <NavIcon name="chevronDown" />
            </button>}
          </section>;
        })}
      </div>}

      {log && (offset > 0 || offset + log.meals.length < log.total) && <div className="actions">
        {offset > 0 && <button className="secondary" onClick={() => setOffset(current => current - pageSize)} disabled={busy}>{t.back}</button>}
        {offset + pageSize < log.total && <button className="secondary" onClick={() => setOffset(current => current + pageSize)} disabled={busy}>{copy.more}</button>}
      </div>}
    </section>
    {confirmation}
    {model.mealConfirmation}
  </>;
}
