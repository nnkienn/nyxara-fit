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
    number, macroGrams, confirm, remove, error,
  } = model;
  const { day, dishSeed, composerVersion, photoReviewId, locale } = model;
  const heading = useRef<HTMLHeadingElement>(null);
  const [tool, setTool] = useState<keyof typeof copy.mealTools>();
  const [manualName, setManualName] = useState<string>();
  const date = draft?.day ?? day;
  const choosing = !!suggestions?.length;
  const inSubView = Boolean(tool || choosing || dishSeed);
  const title = draft
    ? copy.preview
    : tool === "barcode"
      ? copy.mealLabel
      : tool
        ? copy.mealTools[tool]
        : dishSeed
          ? t.nutrition.dishDetails
          : copy.logMeal;
  const locked = busy || !!draft;

  // nnkienn: giữ nội dung ô nhập khi quay lại từ công cụ, món gợi ý hoặc kết quả nhận dạng
  function back() {
    if (draft) {
      void remove(draft);
      return;
    }
    if (tool) {
      setManualName(undefined);
      setTool(undefined);
    } else if (dishSeed) {
      model.clearDishSeed();
    } else {
      model.clearRecognition();
    }
  }

  // nnkienn: đọc lại tiêu đề khi chuyển bước và mở từ đầu khi ghi bữa khác
  useEffect(() => {
    if (!composer.current?.open) return;
    if (manualName && tool === "barcode" && !draft) return;
    heading.current?.focus();
    composer.current.scrollTop = 0;
    composer.current.querySelector(".fit-meal-body")?.scrollTo(0, 0);
  }, [composer, composerVersion, draft, tool, manualName, choosing, dishSeed]);

  const showBack = Boolean(draft || tool || choosing || dishSeed);
  const draftMacros = draft ? ([
    ["protein_g", "protein", t.plan.protein, t.plan.protein],
    ["carb_g", "carbs", t.plan.carbs, copy.carbsShort],
    ["fat_g", "fat", t.plan.fat, copy.fatShort],
  ] as const).filter(([key]) => draft.macros?.[key] != null) : [];

  return <dialog className="fit-weight-dialog fit-meal-dialog" ref={composer} aria-labelledby="meal-dialog-title"
    closedby={locked ? "none" : "closerequest"} onCancel={event => { if (locked) event.preventDefault(); }}
    onClose={() => { setTool(undefined); setManualName(undefined); }}>
    <header className="fit-weight-dialog-heading fit-meal-dialog-head">
      {showBack && <button type="button" className="icon-button" disabled={busy}
        aria-label={draft ? t.nutrition.backToEdit : t.back} onClick={back}>
        <NavIcon name="back" />
      </button>}
      <div className="fit-meal-dialog-title">
        <h2 id="meal-dialog-title" ref={heading} tabIndex={-1}>{title}</h2>
        <time dateTime={date}><NavIcon name="calendar" />{formatPlanDate(date, locale)}</time>
      </div>
      {!draft && <button type="button" className="icon-button" disabled={busy} aria-label={copy.cancel}
        onClick={() => composer.current?.close()}><NavIcon name="close" /></button>}
    </header>
    <div className="flow fit-meal-body">
      {!draft && !busy && <fieldset className="fit-meal-types" data-compact={inSubView || undefined} disabled={busy}>
        <legend className="sr-only">{copy.mealType}</legend>
        {mealTypes.map(type => <label key={type} data-type={type}>
          <input type="radio" name="meal-type" value={type} checked={mealType === type} onChange={() => setMealType(type)} />
          {!inSubView && <svg viewBox="0 0 64 58" aria-hidden="true">
            {mealArt[type].map(([fill, d]) => <path key={d} fill={fill} d={d} />)}
          </svg>}
          <span>{copy.mealTypes[type]}</span>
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
      {draft && <div className="fit-meal-preview flow">
        {photo && <Notice>{copy.pendingMealPhoto}</Notice>}
        <div className="fit-meal-total-card">
          <div className="fit-meal-total">
            <span className="fit-meal-total-label">
              <NavIcon name="meal" />
              {draft.meal_type ? copy.mealTypes[draft.meal_type] : copy.meals}
            </span>
            <strong>{number.format(draft.calories)} <small>{t.plan.calorieUnit}</small></strong>
          </div>
          {draftMacros.length > 0 && <div className="fit-meal-macros fit-meal-total-macros">
            {draftMacros.map(([key, metric, label, shortLabel]) => {
              const amount = draft.macros?.[key];
              return amount == null ? null : <span key={key} data-metric={metric}>
                <i aria-hidden="true" /><span aria-hidden="true">{shortLabel}</span><span className="sr-only">{label}</span> {macroGrams.format(amount)}&nbsp;{t.plan.gram}
              </span>;
            })}
          </div>}
        </div>
        <ul className="fit-meal-items">{draft.items.map((item, index) => {
          const nutrition = mealItemNutrition(item, t, locale);
          return <li key={index}>
            <div><strong>{item.food.name}</strong><strong>{nutrition.energy}</strong></div>
            <small>{number.format(item.amount)} {copy.units[item.food.unit]} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</small>
            {nutrition.macros && <small>{nutrition.macros}</small>}
          </li>;
        })}</ul>
        <div className="fit-meal-sticky-actions">
          <button type="button" className="secondary" onClick={() => remove(draft)} disabled={busy}>{t.nutrition.backToEdit}</button>
          <button type="button" className="button" onClick={() => confirm(draft)} disabled={busy}><NavIcon name="check" />{copy.confirmMeal}</button>
        </div>
      </div>}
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
