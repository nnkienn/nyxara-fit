"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { apiData, dishItem, servingText, type components, type Dish, type DraftItem, type MealItemDisplay, type PhotoReference, type DishServing } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

import { RecipePicker } from "./recipes";
import { DishEstimate } from "./dish-estimate";
import { ManualMeal } from "./manual-meal";

export type DishSeed = { id: string; serving?: DishServing };

// nnkienn: tìm món trong kho và đọc lại khẩu phần khi đổi cách chế biến
export function DishPicker({ seed, busy, onPick, onManual, initialQuery, catalogOnly, onDish }: {
  seed?: DishSeed; busy: boolean; onPick: (item: DraftItem, display: MealItemDisplay) => void; onManual: (name: string) => void;
  initialQuery?: string; catalogOnly?: boolean; onDish?: (id: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.nutrition;
  const servingGroup = useId();
  const [search, setSearch] = useState<{ q: string }>();
  const [matches, setMatches] = useState<(Dish | components["schemas"]["PersonalRecipe"])[]>();
  const [selected, setSelected] = useState(seed?.id);
  const [dish, setDish] = useState<Dish>();
  const [options, setOptions] = useState<string[]>([]);
  const [portion, setPortion] = useState(seed?.serving);
  const [quantity, setQuantity] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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
      setPortion(current => result.portions.find(part => part.unit === current?.unit && part.size === current.size));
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

  return <section className={catalogOnly ? "flow fit-photo-find" : "fit-meal-suggestion flow"} aria-busy={loading || busy}>
    {!seed && <form className="flow" onSubmit={find}>
      <label>{copy.query}<input name="dish-query" type="search" maxLength={120} required disabled={busy}
        defaultValue={initialQuery} /></label>
      <button className="secondary" disabled={busy || loading}>{copy.search}</button>
    </form>}
    {loading && <p role="status">{t.loading}</p>}
    {error && <Notice status="alert">{error}</Notice>}
    {!loading && !selected && matches?.length === 0 && search && (catalogOnly ? <>
      <p>{copy.noDishes}</p>
      <button type="button" className="text-button" disabled={busy} onClick={() => onManual(search.q)}>{copy.manual}</button>
    </> : <>
      <p>{copy.noDishes}</p>
      <DishEstimate key={search.q} name={search.q} busy={busy} onPick={onPick} onManual={onManual} onCatalog={setSelected} />
    </>)}
    {!selected && matches?.map(item => "serving" in item
      ? <RecipePicker key={item.id} recipe={item} busy={busy || loading} onPick={onPick} />
      : <button key={item.id} className="secondary" type="button" disabled={busy || loading}
      onClick={() => onDish ? onDish(item.id) : (setPortion(undefined), setOptions([]), setSelected(item.id))}>{item.name_vi}</button>)}
    {dish && !onDish && <div className="flow">
      <h3>{dish.name_vi}</h3>
      {dish.options.length > 0 && <fieldset className="flow">
        <legend>{copy.options}</legend>
        {dish.options.map(option => <label key={option.id} className="check">
          <input type="checkbox" checked={options.includes(option.id)} disabled={busy || loading}
            onChange={event => setOptions(current => event.target.checked ? [...current, option.id] : current.filter(id => id !== option.id))} />
          {option.name_vi}
        </label>)}
      </fieldset>}
      <fieldset className="flow" disabled={busy || loading}>
        <legend>{copy.size}</legend>
        <p className="muted">{copy.estimate}</p>
        {dish.portions.map(part => <label key={part.unit + part.size} className="check">
          <input type="radio" name={servingGroup} checked={portion === part} onChange={() => setPortion(part)} />
          {servingText(part, t, locale)}
        </label>)}
      </fieldset>
      <label>{t.journal.amount}<input type="number" min=".01" max="100" step="any" value={quantity}
        onChange={event => setQuantity(event.target.value)} disabled={busy} /></label>
      {!!dish.steps.length && <><h4>{copy.steps}</h4><ol>{dish.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></>}
      <p className="muted">{copy.source} · {dish.source}</p>
      <button className="button" type="button" disabled={!portion || !(Number(quantity) > 0 && Number(quantity) <= 100) || busy || loading || !!error}
        onClick={() => { if (portion) onPick(dishItem(dish.id, portion, Number(quantity), options), { name: dish.name_vi, amount: Number(quantity), unit: portion.unit }); }}>{copy.logDish}</button>
    </div>}
  </section>;
}

// nnkienn: giữ kết quả ước tính, nhập nhãn hoặc chọn lại từ kho trong đúng dòng của bữa
export function OtherDish({ name, photo, busy, onStart, onPick, onDish }: {
  name: string; photo?: PhotoReference; busy: boolean; onStart: () => void; onPick: (item: DraftItem, display: MealItemDisplay) => void;
  onDish?: (id: string) => void;
}) {
  const [manual, setManual] = useState<string>();
  const [catalog, setCatalog] = useState<string>();
  if (photo) return <>
    {!manual && <DishPicker initialQuery={name || undefined} catalogOnly onDish={onDish} busy={busy} onPick={onPick} onManual={setManual} />}
    {manual && <ManualMeal inMeal busy={busy} suggestedName={manual}
      onPreview={([item], [display]) => onPick(item, display)} />}
  </>;
  return <>
    {catalog ? <DishPicker seed={{ id: catalog }} busy={busy} onPick={onPick} onManual={setManual} />
      : <DishEstimate onStart={onStart} name={name} photo={photo} busy={busy} onPick={onPick} onManual={setManual} onCatalog={setCatalog} />}
    {manual && <ManualMeal inMeal busy={busy} suggestedName={manual}
      onPreview={([item], [display]) => onPick(item, display)} />}
  </>;
}
