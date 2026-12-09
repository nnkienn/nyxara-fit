"use client";

import Image from "next/image";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { useMealCapture } from "../meal-capture";
import { mealDraftItem, mealTypes, useMealActions, type MealType } from "../use-meal-actions";
import { NutritionSummary } from "./nutrition-summary";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
type MealLog = components["schemas"]["MealLog"];
const pageSize = 10;
const portionSteps = [0.5, 1, 1.5, 2];

// nnkienn: ô khẩu phần kèm nút chọn nhanh ½–2 lần lượng gợi ý, calo vẫn do backend tính khi xem trước
function PortionField({ label, unit, base, initial, disabled }: {
  label: string; unit: string; base: number; initial?: number; disabled: boolean;
}) {
  const { t, locale } = useFitCopy();
  const number = new Intl.NumberFormat(locale);
  const [amount, setAmount] = useState(initial === undefined ? "" : String(initial));
  return <div className="fit-portion">
    <label>{label}<input type="number" name="amount" inputMode="decimal" min="0.01" max={3000} step="any" required
      disabled={disabled} value={amount} onChange={event => setAmount(event.currentTarget.value)} /></label>
    <div className="fit-portion-steps" role="group" aria-label={t.journal.quickPortion}>
      {portionSteps.map(step => {
        const value = Math.min(3000, Math.round(base * step * 100) / 100);
        return <button type="button" key={step} aria-pressed={Number(amount) === value} disabled={disabled}
          onClick={() => setAmount(String(value))}>{number.format(value)} {unit}</button>;
      })}
    </div>
  </div>;
}

// nnkienn: tìm món, đọc bản nháp được tính sẵn và xác nhận trước khi cộng vào ngày
export function MealJournal({ day, today, targetVersion, onLockChange, onChange }: {
  day: string; today: boolean; targetVersion: number; onLockChange: (state: "busy" | "draft" | undefined) => void;
  onChange: () => void;
}) {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const { photo, setPhoto } = useMealCapture();
  const processedPhoto = useRef<File>(undefined);
  const composer = useRef<HTMLDialogElement>(null);
  const meal = useMealActions();
  const { busy, error, setError } = meal;
  const [history, setHistory] = useState<components["schemas"]["MealHistoryDay"]>();
  const [daily, setDaily] = useState<components["schemas"]["DailyMeals"]>();
  const [suggestions, setSuggestions] = useState<Suggestion[]>();
  const [draft, setDraft] = useState<Meal>();
  const [editing, setEditing] = useState<Meal>();
  const [mealType, setMealType] = useState<MealType>();
  const [rescue, setRescue] = useState<Suggestion[]>();
  const [rescueError, setRescueError] = useState("");
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [undoable, setUndoable] = useState<Meal>();
  const number = new Intl.NumberFormat(locale);
  const macroGrams = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });

  // nnkienn: đọc tổng cả ngày và đúng trang danh sách từ API
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    const query = { day, limit: pageSize, offset };
    try {
      if (today) {
        const result = apiData(await browserApi.GET("/meals/today", { params: { query }, signal }));
        if (!signal?.aborted) setDaily(result);
      } else {
        const result = apiData(await browserApi.GET("/meals", { params: { query }, signal }));
        if (!signal?.aborted) setHistory(result);
      }
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, t.error, t.offline));
    }
  }, [day, offset, t.error, t.offline, today]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, targetVersion]);

  // nnkienn: tải lại gợi ý món mỗi khi tổng hôm nay đổi, vì phần còn lại do backend tính
  useEffect(() => {
    if (!today || !daily) return;
    const controller = new AbortController();
    setRescueError("");
    void browserApi.GET("/meals/rescue", { signal: controller.signal }).then(apiData)
      .then(items => { if (!controller.signal.aborted) setRescue(items); })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setRescueError(errorText(failure, t.error, t.offline));
      });
    return () => controller.abort();
  }, [daily, today, t.error, t.offline]);

  useEffect(() => {
    onLockChange(draft ? "draft" : busy ? "busy" : undefined);
  }, [busy, draft, onLockChange]);

  // nnkienn: gom lỗi thao tác nhưng giữ trạng thái tải lịch sử riêng
  function run(action: () => Promise<void>) {
    return meal.run(async () => {
      setMessage("");
      await action();
    });
  }

  // nnkienn: bữa backend đã tự lưu thì đóng ô ghi, báo calo còn lại và cho hoàn tác; còn lại hiện món để chọn
  async function applyLog(result: MealLog) {
    if (result.status !== "saved" || !result.meal) {
      setSuggestions(result.suggestions);
      return;
    }
    setSuggestions(undefined);
    composer.current?.close();
    setUndoable(result.meal);
    setMessage(today && result.remaining_calories != null
      ? copy.mealLogged.replace("{calories}", number.format(result.meal.calories))
        .replace("{remaining}", number.format(result.remaining_calories))
      : copy.mealSaved);
    onChange();
    if (offset === 0) await load();
    else setOffset(0);
  }

  // nnkienn: gửi nguyên câu cho backend tách món, quy gram và tự lưu khi chắc chắn
  function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("meal")).trim();
    if (!text) return;
    void run(async () => {
      setSuggestions(undefined);
      await applyLog(await meal.log({ text, day, meal_type: mealType }));
      form.reset();
    });
  }

  // nnkienn: hoàn tác bữa vừa tự lưu bằng API xóa có sẵn
  function undo(entry: Meal) {
    void run(async () => {
      await meal.remove(entry.id);
      setUndoable(undefined);
      setMessage(copy.mealUndone);
      onChange();
      await load();
    });
  }

  // nnkienn: nén còn 768 px và bỏ metadata ảnh trước khi gửi đến API ghi bữa
  function analyzePhoto(file: File) {
    void run(async () => {
      setSuggestions(undefined);
      let image: Blob;
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error();
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        try {
          const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error();
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          image = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), "image/jpeg", 0.8);
          });
        } finally {
          bitmap.close();
        }
      } catch {
        setError(copy.photoInvalid);
        return;
      }
      await applyLog(apiData(await browserApi.POST("/meals/log/photo", {
        params: { query: { day, meal_type: mealType } },
        headers: { "Content-Type": "image/jpeg" }, body: "", bodySerializer: () => image,
      })));
    });
  }

  // nnkienn: dùng chung bước nhận dạng và giữ bản nháp đang chờ xác nhận
  const analyzeCapturedPhoto = useEffectEvent(analyzePhoto);
  useEffect(() => {
    if (!photo || busy || draft || processedPhoto.current === photo) return;
    processedPhoto.current = photo;
    if (!composer.current?.open) composer.current?.showModal();
    setPhoto(undefined);
    analyzeCapturedPhoto(photo);
  }, [photo, busy, draft, setPhoto]);

  // nnkienn: tạo bản nháp từ món và gram đã được người dùng kiểm tra
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const items = fields.getAll("food").map((_, index) => mealDraftItem(fields, suggestions?.[index], index));
    void run(async () => {
      setDraft(await meal.createDraft({ day, items, meal_type: mealType }));
    });
  }

  // nnkienn: xác nhận cùng mã bản nháp để thao tác có thể gửi lại an toàn
  function confirm(entry: Meal) {
    void run(async () => {
      setUndoable(await meal.confirm(entry.id));
      setDraft(undefined);
      setSuggestions(undefined);
      setMessage(copy.mealSaved);
      composer.current?.close();
      onChange();
      if (offset === 0) await load();
      else setOffset(0);
    });
  }

  // nnkienn: xác nhận xóa bữa đã ghi, cho hủy nháp ngay từ màn xem trước
  async function remove(entry: Meal) {
    if (entry.id !== draft?.id && !await requestConfirmation(copy.confirmDelete, copy.remove, true)) return;
    void run(async () => {
      await meal.remove(entry.id);
      if (undoable?.id === entry.id) setUndoable(undefined);
      if (draft?.id === entry.id) setDraft(undefined);
      else {
        onChange();
        if (offset > 0 && (history ?? daily)?.meals.length === 1) setOffset(current => current - pageSize);
        else await load();
      }
      if (editing?.id === entry.id) setEditing(undefined);
    });
  }

  // nnkienn: chỉ gửi khẩu phần khi chỉnh bữa, dùng nhãn và phép tính đã lưu ở backend
  function savePortions(event: FormEvent<HTMLFormElement>, meal: Meal) {
    event.preventDefault();
    const amounts = new FormData(event.currentTarget).getAll("amount").map(Number);
    void run(async () => {
      apiData(await browserApi.PUT("/meals/{meal_id}/portions", { params: { path: { meal_id: meal.id } }, body: { amounts } }));
      setEditing(undefined);
      await load();
    });
  }

  // nnkienn: mở ô ghi bữa với loại bữa đã chọn sẵn khi bấm + ở nhóm bữa
  function openComposer(type?: MealType) {
    setError("");
    setMealType(type);
    if (!composer.current?.open) composer.current?.showModal();
  }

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
    <dialog className="fit-weight-dialog" ref={composer} aria-labelledby="meal-dialog-title"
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
    {suggestions && !draft && (suggestions.length ? <form className="flow" onSubmit={preview}>
      {suggestions.map((item, index) => <fieldset className="fit-meal-suggestion flow" key={index}>
        <legend>{item.name}</legend>
        {item.food_id ? <input type="hidden" name="food" value={item.food_id} /> : <label>{copy.selectFood}
          <select name="food" required defaultValue="" disabled={busy}>
            <option value="" disabled>{t.choose}</option>
            {item.candidates?.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.label.name}</option>)}
          </select>
        </label>}
        {!item.food_id && !item.candidates?.length && <p className="muted">{copy.noSuggestions}</p>}
        {item.portion_text && <p className="muted">{item.portion_text}</p>}
        <PortionField label={`${copy.amount} (${gram})`} unit={gram} base={item.amount_g ?? 100}
          initial={item.amount_g ?? undefined} disabled={busy} />
      </fieldset>)}
      <button className="secondary" disabled={busy || !mealType || suggestions.some(item => !item.food_id && !item.candidates?.length)}>{copy.preview}</button>
    </form> : <p className="muted">{copy.noSuggestions}</p>)}
    {draft && <div className="fit-meal-suggestion flow">
      {photo && <Notice>{copy.pendingMealPhoto}</Notice>}
      <h3>{copy.preview}</h3>
      {draft.meal_type && <span className="fit-tag">{copy.mealTypes[draft.meal_type]}</span>}
      <ul>{draft.items.map((item, index) => <li key={index}>
        {item.food.name}, {number.format(item.amount)} {copy.units[item.food.unit]}, {number.format(item.calories)} {t.plan.calorieUnit}
      </li>)}</ul>
      <p><strong>{number.format(draft.calories)} {t.plan.calorieUnit}</strong></p>
      <div className="actions">
        <button className="button" onClick={() => confirm(draft)} disabled={busy}>{copy.confirmMeal}</button>
        <button className="secondary" onClick={() => remove(draft)} disabled={busy}>{copy.cancel}</button>
      </div>
    </div>}
      {busy && <Notice>{copy.working}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      </div>
    </dialog>
    {busy && <Notice>{copy.working}</Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {(message || undoable) && <div className="actions">{message && <Notice>{message}</Notice>}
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
    {daily && rescue && rescue.length > 0 && <section className="fit-rescue" aria-labelledby="rescue-title">
      <h3 id="rescue-title">{copy.rescueTitle.replace("{amount}", number.format(daily.remaining_calories))}</h3>
      <ul>{rescue.map(item => <li key={item.food_id}>
        <span className="fit-rescue-name"><strong>{item.name}</strong>
          <small className="fit-rescue-meta">
            {item.amount_g != null && <span>{number.format(item.amount_g)} {gram}</span>}
            {item.calories != null && <span>{number.format(item.calories)} {t.plan.calorieUnit}</span>}
            {item.macros?.protein_g != null &&
              <span>{copy.rescueProtein.replace("{amount}", macroGrams.format(item.macros.protein_g))}</span>}
          </small>
        </span>
        <button type="button" className="secondary" disabled={busy || !!draft}
          onClick={() => { openComposer(); setSuggestions([item]); }}>{copy.rescueLog}</button>
      </li>)}</ul>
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
          <ul className="fit-nutrition-log">{meal.items.map((item, index) => <li key={index}>
            <span>{item.food.name}</span>
            <span>{number.format(item.amount)} {copy.units[item.food.unit]}, {number.format(item.calories)} {t.plan.calorieUnit}</span>
          </li>)}</ul>
          <div className="actions">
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
  </>;
}
