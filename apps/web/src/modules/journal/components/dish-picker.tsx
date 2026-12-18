"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { apiData, dishItem, type components, type Dish, type DraftItem, type MealItemDisplay, type PhotoReference, type DishServing } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

import { RecipePicker } from "./recipes";
import { DishEstimate } from "./dish-estimate";
import { ManualMeal } from "./manual-meal";
import { QuantityStepper, ServingOptions, ServingSummary } from "./dish-serving-ui";

export type DishSeed = { id: string; serving?: DishServing };

// nnkienn: chọn khẩu phần mặc định theo default_portion_index từ backend
function defaultPortion(dish: Pick<Dish, "portions" | "default_portion_index">, current?: DishServing) {
  if (current) {
    const matched = dish.portions.find(part => part.unit === current.unit && part.size === current.size);
    if (matched) return matched;
  }
  return dish.portions[dish.default_portion_index ?? 0] ?? dish.portions[0];
}

// nnkienn: tìm món trong kho và đọc lại khẩu phần khi đổi cách chế biến
export function DishPicker({ seed, busy, onPick, onManual, initialQuery, catalogOnly, onDish }: {
  seed?: DishSeed; busy: boolean; onPick: (item: DraftItem, display: MealItemDisplay) => void; onManual: (name: string) => void;
  initialQuery?: string; catalogOnly?: boolean; onDish?: (id: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.nutrition;
  const servingGroup = useId();
  const searchInputId = useId();
  const [search, setSearch] = useState<{ q: string }>();
  const [matches, setMatches] = useState<(Dish | components["schemas"]["PersonalRecipe"])[]>();
  const [selected, setSelected] = useState(seed?.id);
  const [dish, setDish] = useState<Dish>();
  const [options, setOptions] = useState<string[]>([]);
  const [portion, setPortion] = useState(seed?.serving);
  const [quantity, setQuantity] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

  useEffect(() => {
    const q = initialQuery?.trim();
    if (q) setSearch({ q });
  }, [initialQuery]);

  useEffect(() => {
    if (!search) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    void browserApi.GET("/dishes", { params: { query: search }, signal }).then(apiData).then(items => {
      if (!signal.aborted) setMatches(items);
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, t.error, t.offline]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    void browserApi.GET("/dishes/{dish_id}", {
      params: { path: { dish_id: selected }, query: { option: options.length ? options : undefined } },
      querySerializer: { array: { style: "form", explode: true } }, signal,
    }).then(apiData).then(result => {
      if (signal.aborted) return;
      setDish(result);
      setPortion(current => defaultPortion(result, current));
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected, options, t.error, t.offline]);

  // nnkienn: tra theo câu người dùng nhập, backend xử lý tên không dấu
  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("dish-query")).trim();
    if (!q) return;
    setSelected(undefined);
    setDish(undefined);
    setMatches(undefined);
    setSearch({ q });
  }

  const parsedQty = Number(quantity.replace(",", "."));
  const validQty = parsedQty > 0 && parsedQty <= 100;

  return <section className={catalogOnly ? "flow fit-photo-find" : "fit-dish-picker flow"} aria-busy={loading || busy}>
    {!seed && (!dish || onDish) && <form className="fit-dish-search-form flow" onSubmit={find}>
      <label className="fit-photo-section-label" htmlFor={searchInputId}>{copy.query}</label>
      <div className="fit-dish-search-row">
        <span className="fit-dish-search-icon" aria-hidden="true"><NavIcon name="search" /></span>
        <input id={searchInputId} name="dish-query" type="search" maxLength={120} required disabled={busy}
          placeholder={copy.searchPlaceholder} defaultValue={initialQuery} />
        <button className="button fit-dish-search-submit" disabled={busy || loading}>{t.journal.mealTools.search}</button>
      </div>
    </form>}
    {!seed && !search && !selected && !loading && <p className="muted fit-dish-hint">{copy.dishSearchHint}</p>}
    {loading && <p className="fit-inline-status" role="status">{t.loading}</p>}
    {error && <Notice status="alert">{error}</Notice>}
    {!loading && !selected && matches?.length === 0 && search && (catalogOnly ? <div className="fit-empty-card">
      <p>{copy.noDishes}</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => onManual(search.q)}>{copy.manual}</button>
    </div> : <div className="fit-empty-card flow">
      <p>{copy.noDishes}</p>
      <DishEstimate key={search.q} name={search.q} busy={busy} onPick={onPick} onManual={onManual} onCatalog={setSelected} />
    </div>)}
    {!selected && !!matches?.length && <div className="fit-dish-results">
      {matches.map(item => {
        if ("serving" in item) {
          return <RecipePicker key={item.id} recipe={item} busy={busy || loading} onPick={onPick} />;
        }
        const previewPart = defaultPortion(item);
        return <button key={item.id} className="fit-dish-result" type="button" disabled={busy || loading}
          onClick={() => onDish ? onDish(item.id) : (setPortion(undefined), setOptions([]), setQuantity("1"), setSelected(item.id))}>
          <span className="fit-dish-result-info">
            <strong>{item.name_vi}</strong>
            {previewPart && <small>
              {previewPart.unit} {copy.sizes[previewPart.size]} · {n.format(previewPart.item.amount)} {t.plan.gram}
            </small>}
          </span>
          {previewPart && <span className="fit-dish-result-kcal">
            <strong>{n.format(previewPart.item.calories)}</strong>
            <small>{t.plan.calorieUnit}</small>
          </span>}
          <span className="fit-dish-result-arrow" aria-hidden="true"><NavIcon name="forward" /></span>
        </button>;
      })}
    </div>}
    {dish && !onDish && <>
      <div className="fit-dish-detail flow">
        <div className="fit-dish-detail-head">
          <h3>{dish.name_vi}</h3>
          {!seed && <button type="button" className="fit-inline-action" disabled={busy || loading}
            onClick={() => { setSelected(undefined); setDish(undefined); setOptions([]); setPortion(undefined); }}>
            <NavIcon name="search" /><span>{copy.pickAnother}</span>
          </button>}
        </div>

        {portion && <ServingSummary serving={portion} />}

        {dish.options.length > 0 && <fieldset className="fit-dish-section">
          <legend>{copy.options}</legend>
          <div className="fit-option-chips">
            {dish.options.map(option => {
              const active = options.includes(option.id);
              return <label key={option.id} className="fit-option-chip" data-selected={active || undefined}>
                <input className="sr-only" type="checkbox" checked={active} disabled={busy || loading}
                  onChange={event => setOptions(current => event.target.checked
                    ? [...current, option.id]
                    : current.filter(id => id !== option.id))} />
                <span className="fit-option-check" aria-hidden="true">{active && <NavIcon name="check" />}</span>
                <span>{option.name_vi}</span>
              </label>;
            })}
          </div>
        </fieldset>}

        <fieldset className="fit-dish-section" disabled={busy || loading}>
          <legend>{copy.size}</legend>
          <ServingOptions portions={dish.portions} selected={portion} onSelect={setPortion}
            disabled={busy || loading} name={servingGroup} />
        </fieldset>

        <div className="fit-dish-section">
          <QuantityStepper label={copy.servingCount} value={quantity} onChange={setQuantity} disabled={busy || loading} />
        </div>

        {(!!dish.steps.length || dish.source) && <details className="fit-dish-disclosure">
          <summary>
            <span>{copy.recipeDetails}</span>
            <NavIcon name="chevronDown" />
          </summary>
          <div className="fit-dish-disclosure-body flow">
            {!!dish.steps.length && <>
              <h4>{copy.steps}</h4>
              <ol className="fit-dish-steps">{dish.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
            </>}
            {dish.source && <p className="muted fit-dish-source">{copy.source} · {dish.source}</p>}
          </div>
        </details>}
      </div>

      <div className="fit-meal-sticky-actions">
        <button className="button" type="button" disabled={!portion || !validQty || busy || loading || !!error}
          onClick={() => {
            if (portion) onPick(dishItem(dish.id, portion, parsedQty, options), {
              name: dish.name_vi, amount: parsedQty, unit: portion.unit,
            });
          }}><NavIcon name="check" />{copy.logDish}</button>
      </div>
    </>}
  </section>;
}

// nnkienn: giữ kết quả ước tính, nhập nhãn hoặc chọn lại từ kho trong đúng dòng của bữa
export function OtherDish({ name, photo, busy, onStart, onPick, onDish }: {
  name: string; photo?: PhotoReference; busy: boolean; onStart: () => void; onPick: (item: DraftItem, display: MealItemDisplay) => void;
  onDish?: (id: string) => void;
}) {
  const [manual, setManual] = useState<string>();
  const [catalog, setCatalog] = useState<string>();
  if (photo) return <div className="flow">
    {!manual && <DishPicker initialQuery={name || undefined} catalogOnly onDish={onDish} busy={busy} onPick={onPick} onManual={setManual} />}
    {manual && <ManualMeal inMeal busy={busy} suggestedName={manual}
      onPreview={([item], [display]) => onPick(item, display)} />}
  </div>;
  return <div className="flow">
    {catalog ? <DishPicker seed={{ id: catalog }} busy={busy} onPick={onPick} onManual={setManual} />
      : <DishEstimate onStart={onStart} name={name} photo={photo} busy={busy} onPick={onPick} onManual={setManual} onCatalog={setCatalog} />}
    {manual && <ManualMeal inMeal busy={busy} suggestedName={manual}
      onPreview={([item], [display]) => onPick(item, display)} />}
  </div>;
}
