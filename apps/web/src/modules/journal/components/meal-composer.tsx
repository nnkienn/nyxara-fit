"use client";

import { useEffect, useState } from "react";
import { apiData, mealItemNutrition, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon,Notice } from "@/components/layout/shell";
import { mealTypes } from "../use-meal-actions";

import { QuotaNotice } from "@/modules/settings/components/billing-plan";
import { RecipeBook } from "./recipes";
import { DishPicker } from "./dish-picker";
import { LabelEntry } from "./manual-meal";
import { MealRecognition } from "./meal-recognition";
import type { useMealJournal } from "../hooks/use-meal-journal";

// nnkienn: hiển thị biểu mẫu và bước xác nhận bữa
export function MealComposer({ model }: { model: ReturnType<typeof useMealJournal> }) {
  const {
    composer, busy, draft, copy, mealType, setMealType, analyzePhoto, analyze, suggestions, preview, t, photo,
    number, confirm, remove, error,
  } = model;
  const { dishSeed, composerVersion, photoReviewId, locale } = model;
  const [manual, setManual] = useState<{ version: number; name: string }>();
  return <dialog className="fit-weight-dialog" ref={composer} aria-labelledby="meal-dialog-title"
      onCancel={event => { if (busy || draft) event.preventDefault(); }}>
      <header className="fit-weight-dialog-heading">
        <h2 id="meal-dialog-title">{copy.logMeal}</h2>
        <button type="button" className="secondary icon-button" disabled={busy || !!draft} aria-label={copy.cancel}
          onClick={() => composer.current?.close()}><NavIcon name="close" /></button>
      </header>
      <div className="flow fit-meal-dialog-body">
    {!draft && <fieldset className="fit-meal-types">
      <legend>{copy.mealType}</legend>
      {mealTypes.map(type => <label key={type} data-type={type}>
        <input type="radio" name="meal-type" value={type} checked={mealType === type} disabled={busy}
          onChange={() => setMealType(type)} />{copy.mealTypes[type]}
      </label>)}
    </fieldset>}
    {!draft && <div className="flow fit-nutrition-photo">
      {model.photoQuota && <QuotaNotice />}
      <p id="meal-photo-hint" className="muted">{copy.mealPhotoHint}</p>
      <input id="meal-photo" className="fit-meal-photo-input" type="file" accept="image/*" capture="environment"
        aria-describedby="meal-photo-hint" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) analyzePhoto(file);
        }} />
      <label className="secondary fit-meal-photo-label" htmlFor="meal-photo">{copy.webMealPhoto}</label>
    </div>}
    {!draft && <form className="flow" onSubmit={analyze}>
      <label>{copy.mealInput}<textarea name="meal" placeholder={copy.mealExample} maxLength={800} rows={2} required disabled={busy} /></label>
      <button className="button" disabled={busy}>{copy.analyze}</button>
    </form>}
    {!!composerVersion && !draft && !dishSeed && !suggestions?.length &&
      <RecipeBook key={composerVersion} onPick={(item, name) => preview([item], [name])} />}
    {!!composerVersion && !busy && !draft && !dishSeed && !suggestions?.length && <div key={composerVersion} className="flow">
      <QuickMeals model={model} favorites />
      <QuickMeals model={model} />
    </div>}
    <div className={draft ? undefined : "flow"} hidden={!!draft}>
      {suggestions && <MealRecognition key={`recognition-${model.recognitionVersion}`} suggestions={suggestions}
        busy={busy} photoReviewId={photoReviewId} onPreview={(items, names, shared) => preview(items, names, photoReviewId, shared)} />}
      <DishPicker key={`catalog-${composerVersion}`} seed={dishSeed} busy={busy} onPick={(item, name) => preview([item], [name])}
        onManual={name => setManual({ version: composerVersion, name })} />
      {!dishSeed && <LabelEntry key={`manual-${composerVersion}-${manual?.name ?? ""}`} busy={busy} onPreview={preview}
        suggestedName={manual?.version === composerVersion ? manual.name : undefined} />}
    </div>
    {draft && <div className="fit-meal-suggestion flow">
      {photo && <Notice>{copy.pendingMealPhoto}</Notice>}
      <h3>{copy.preview}</h3>
      {draft.meal_type && <span className="fit-tag">{copy.mealTypes[draft.meal_type]}</span>}
      <ul>{draft.items.map((item, index) => {
        const nutrition = mealItemNutrition(item, t, locale);
        return <li key={index}>
          {item.food.name} · {number.format(item.amount)} {copy.units[item.food.unit]} · {nutrition.energy} · {item.food.recipe_id ? t.recipes.title : nutrition.source}
          {nutrition.macros && <div className="muted">{nutrition.macros}</div>}
        </li>;
      })}</ul>
      <p><strong>{number.format(draft.calories)} {t.plan.calorieUnit}</strong></p>
      <div className="actions">
        <button className="button" onClick={() => confirm(draft)} disabled={busy}>{copy.confirmMeal}</button>
        <button className="secondary" onClick={() => remove(draft)} disabled={busy}>{copy.cancel}</button>
      </div>
    </div>}
      {busy && <Notice>{copy.working}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      </div>
    </dialog>;
}

// nnkienn: đọc bữa gần đây khi mở ô ghi và dùng lại bước xác nhận ăn lại
function QuickMeals({ model, favorites }: { favorites?: boolean; model: ReturnType<typeof useMealJournal> }) {
  const { t, composer, number, repeat } = model;
  const [meals, setMeals] = useState<components["schemas"]["Meal"][]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!composer.current?.open) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = favorites ? browserApi.GET("/meals/favorites", { signal })
      : browserApi.GET("/meals/recent", { params: { query: { limit: 5 } }, signal });
    void request.then(apiData).then(result => {
      if (!signal.aborted) setMeals(result);
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
    });
    return () => controller.abort();
  }, [favorites, composer, t.error, t.offline]);

  if (error) return <Notice status="alert">{error}</Notice>;
  if (!meals.length) return null;
  return <section className="flow">
    <h3>{favorites ? t.nutrition.favoriteMeals : t.nutrition.recentMeals}</h3>
    {meals.map(meal => <button className="secondary" key={meal.id} type="button" onClick={() => repeat(meal)}>
      {t.nutrition.repeat} · {meal.items.map(item => item.food.name).join(", ")} · {number.format(meal.calories)} {t.plan.calorieUnit}
    </button>)}
  </section>;
}
