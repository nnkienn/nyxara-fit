"use client";

import { useEffect, useRef, useState } from "react";
import { apiData, formatPlanDate, mealArt, mealItemNutrition, mealTools, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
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
    composer, busy, draft, copy, mealType, setMealType, analyzePhoto, analyze, suggestions, preview, t, photo, photoWait,
    number, confirm, remove, error,
  } = model;
  const { day, dishSeed, composerVersion, photoReviewId, locale } = model;
  const heading = useRef<HTMLHeadingElement>(null);
  const [tool, setTool] = useState<keyof typeof copy.mealTools>();
  const [manualName, setManualName] = useState<string>();
  const date = draft?.day ?? day;
  const title = tool === "barcode" ? copy.mealLabel : tool ? copy.mealTools[tool] : copy.logMeal;
  const locked = busy || !!draft;
  const choosing = !!suggestions?.length;

  // nnkienn: giữ nội dung ô nhập khi quay lại từ công cụ hoặc kết quả nhận dạng
  function back() {
    if (tool) {
      setManualName(undefined);
      setTool(undefined);
    } else model.clearRecognition();
  }

  // nnkienn: đọc lại tiêu đề khi chuyển bước và mở từ đầu khi ghi bữa khác
  useEffect(() => {
    if (!composer.current?.open) return;
    if (manualName && tool === "barcode" && !draft) return;
    heading.current?.focus();
    composer.current.scrollTop = 0;
    composer.current.querySelector(".fit-meal-body")?.scrollTo(0, 0);
  }, [composer, composerVersion, draft, tool, manualName, choosing]);

  return <dialog className="fit-weight-dialog fit-meal-dialog" ref={composer} aria-labelledby="meal-dialog-title"
    closedby={locked ? "none" : "closerequest"} onCancel={event => { if (locked) event.preventDefault(); }}
    onClose={() => { setTool(undefined); setManualName(undefined); }}>
    <header className="fit-weight-dialog-heading">
      {(tool || choosing) && !draft && <button type="button" className="icon-button" disabled={busy} aria-label={t.back}
        onClick={back}><NavIcon name="back" /></button>}
      <div>
        <h2 id="meal-dialog-title" ref={heading} tabIndex={-1}>{draft ? copy.preview : title}</h2>
        <time dateTime={date}><NavIcon name="calendar" />{formatPlanDate(date, locale)}</time>
      </div>
      {!draft && <button type="button" className="icon-button" disabled={busy} aria-label={copy.cancel}
        onClick={() => composer.current?.close()}><NavIcon name="close" /></button>}
    </header>
    <div className="flow fit-meal-body">
      {!draft && !busy && <fieldset className="fit-meal-types" disabled={busy}>
        <legend className="sr-only">{copy.mealType}</legend>
        {mealTypes.map(type => <label key={type} data-type={type}>
          <input type="radio" name="meal-type" value={type} checked={mealType === type} onChange={() => setMealType(type)} />
          <svg viewBox="0 0 64 58" aria-hidden="true">
            {mealArt[type].map(([fill, d]) => <path key={d} fill={fill} d={d} />)}
          </svg>
          {copy.mealTypes[type]}
          {mealType === type && <NavIcon name="check" />}
        </label>)}
      </fieldset>}
      {model.photoQuota && <QuotaNotice />}
      {busy && !draft && !choosing && photoWait ? <MealHunt steps={copy.hunt} /> : null}
      {busy && !draft && !choosing && !photoWait ? <Notice>{copy.working}</Notice> : null}
      {error && <Notice status="alert">{error}</Notice>}
      {!dishSeed && <div key={composerVersion} hidden={busy || !!tool || choosing || !!draft} className="fit-meal-compose">
        <form id="meal-description" onSubmit={analyze}>
          <label>{copy.mealInput}
            <textarea name="meal" placeholder={copy.mealExample} maxLength={800} rows={2} required disabled={busy} />
          </label>
        </form>
        <div className="actions">
          <input id="meal-photo" className="fit-meal-photo-input" type="file" accept="image/*" capture="environment"
            aria-describedby="meal-photo-hint" disabled={busy} onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) analyzePhoto(file);
            }} />
          <label className="secondary fit-meal-photo-label" htmlFor="meal-photo" title={copy.webMealPhoto}>
            <NavIcon name="camera" />{copy.takePhoto}
          </label>
          <button form="meal-description" className="button" disabled={busy}>{copy.analyze}<NavIcon name="arrowRight" /></button>
        </div>
        <p id="meal-photo-hint" className="muted">{copy.photoNote}</p>
        <div className="fit-meal-tools">
          {mealTools.map(icon => <button key={icon} type="button" disabled={busy}
            onClick={() => setTool(icon)} data-tool={icon}>
            <NavIcon name={icon} />{copy.mealTools[icon]}
          </button>)}
        </div>
      </div>}
      {suggestions && <div hidden={!!draft || !!tool}>
        <MealRecognition key={model.recognitionVersion} suggestions={suggestions}
          busy={busy} photoReviewId={photoReviewId} onPreview={(items, names, shared) => preview(items, names, photoReviewId, shared)} />
      </div>}
      {(tool || dishSeed) && <div key={`tool-${composerVersion}`} hidden={!!draft}>
        {(tool === "search" || dishSeed) && <DishPicker seed={dishSeed} busy={busy}
          onPick={(item, name) => preview([item], [name])} onManual={name => { setManualName(name); setTool("barcode"); }} />}
        {tool === "bowl" && <RecipeBook onPick={(item, name) => preview([item], [name])} />}
        {tool === "barcode" && <div className="flow fit-meal-labels">
          <LabelEntry busy={busy} onPreview={preview} suggestedName={manualName} />
        </div>}
        {tool === "history" && <div className="flow">
          <QuickMeals model={model} favorites />
          <QuickMeals model={model} />
        </div>}
      </div>}
      {draft && <>
        {photo && <Notice>{copy.pendingMealPhoto}</Notice>}
        <div className="fit-meal-total">
          <NavIcon name="meal" />
          {draft.meal_type ? copy.mealTypes[draft.meal_type] : copy.meals}
          <strong>{number.format(draft.calories)} {t.plan.calorieUnit}</strong>
        </div>
        <ul className="fit-meal-items">{draft.items.map((item, index) => {
          const nutrition = mealItemNutrition(item, t, locale);
          return <li key={index}>
            <div><strong>{item.food.name}</strong><strong>{nutrition.energy}</strong></div>
            <small>{number.format(item.amount)} {copy.units[item.food.unit]} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</small>
            {nutrition.macros && <small>{nutrition.macros}</small>}
          </li>;
        })}</ul>
        <div className="actions">
          <button className="secondary" onClick={() => remove(draft)} disabled={busy}>{copy.cancel}</button>
          <button className="button" onClick={() => confirm(draft)} disabled={busy}><NavIcon name="check" />{copy.confirmMeal}</button>
        </div>
      </>}
    </div>
  </dialog>;
}

// nnkienn: đĩa đứng yên, kính lúp đi tìm, ba bước luôn hiện để biết bấm gì khi xong
function MealHunt({ steps }: { steps: { look: string; search: string; tap: string } }) {
  const lines = [steps.look, steps.search, steps.tap];
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep(current => (current + 1) % lines.length), 2400);
    return () => clearInterval(timer);
  }, [lines.length]);
  return <div className="fit-meal-wait" role="status" aria-live="polite">
    <svg className="fit-meal-hunt" viewBox="0 0 64 58" aria-hidden="true">
      {mealArt.lunch.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}
      <g className="fit-meal-hunt-glass">
        <circle cx="16" cy="14" r="7" />
        <path d="M21 19 L28 27" />
      </g>
    </svg>
    <ol className="fit-meal-hunt-steps">
      {lines.map((line, index) => <li key={line} aria-current={index === step ? "step" : undefined}>{line}</li>)}
    </ol>
  </div>;
}

// nnkienn: đọc bữa gần đây khi mở ô ghi và dùng lại bước xác nhận ăn lại
function QuickMeals({ model, favorites }: { favorites?: boolean; model: ReturnType<typeof useMealJournal> }) {
  const { t, number, repeat, busy } = model;
  const [meals, setMeals] = useState<components["schemas"]["Meal"][]>();
  const [error, setError] = useState("");
  useEffect(() => {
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
  }, [favorites, t.error, t.offline]);

  if (error) return <Notice status="alert">{error}</Notice>;
  if (!meals) return favorites ? null : <p role="status">{t.loading}</p>;
  if (!meals.length) return favorites ? null : <p className="muted">{t.journal.noRecentMeals}</p>;
  return <section className="fit-meal-quick">
    <h3>{favorites ? t.nutrition.favoriteMeals : t.nutrition.recentMeals}</h3>
    {meals.map(meal => <button key={meal.id} type="button" disabled={busy} onClick={() => repeat(meal)}>
      <span>{meal.items.map(item => item.food.name).join(", ")}</span>
      <small>{number.format(meal.calories)} {t.plan.calorieUnit}</small>
      <strong>{t.nutrition.repeat}</strong>
    </button>)}
  </section>;
}
