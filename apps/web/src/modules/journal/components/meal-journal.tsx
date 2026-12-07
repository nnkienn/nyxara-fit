"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useMealCapture } from "../meal-capture";
import { NutritionSummary } from "./nutrition-summary";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
const pageSize = 10;

// nnkienn: tìm món, đọc bản nháp được tính sẵn và xác nhận trước khi cộng vào ngày
export function MealJournal({ day, today, targetVersion, onLockChange, mealsVisible }: {
  mealsVisible: boolean;
  day: string; today: boolean; targetVersion: number; onLockChange: (state: "busy" | "draft" | undefined) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const { photo, setPhoto } = useMealCapture();
  const processedPhoto = useRef<File>(undefined);
  const composer = useRef<HTMLDialogElement>(null);
  const writing = useRef(false);
  const [history, setHistory] = useState<components["schemas"]["MealHistoryDay"]>();
  const [daily, setDaily] = useState<components["schemas"]["DailyMeals"]>();
  const [suggestions, setSuggestions] = useState<Suggestion[]>();
  const [draft, setDraft] = useState<Meal>();
  const [editing, setEditing] = useState<Meal>();
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const number = new Intl.NumberFormat(locale);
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

  useEffect(() => {
    onLockChange(draft ? "draft" : busy ? "busy" : undefined);
  }, [busy, draft, onLockChange]);

  // nnkienn: gom lỗi thao tác nhưng giữ trạng thái tải lịch sử riêng
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); }
    catch (failure) { setError(errorText(failure, t.error)); }
    finally { writing.current = false; setBusy(false); }
  }

  // nnkienn: để máy chủ tìm món thay vì tách hoặc dự đoán tên món trong giao diện
  function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("meal")).trim();
    if (!text) return;
    void run(async () => {
      setSuggestions(undefined);
      setSuggestions(apiData(await browserApi.POST("/meals/recognition", { body: { text } })));
    });
  }

  // nnkienn: nén và bỏ metadata ảnh trước khi gửi đến API nhận dạng hiện có
  function analyzePhoto(file: File) {
    void run(async () => {
      setSuggestions(undefined);
      let image: Blob;
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error();
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        try {
          const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error();
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          image = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), "image/jpeg", 0.85);
          });
        } finally {
          bitmap.close();
        }
      } catch {
        setError(copy.photoInvalid);
        return;
      }
      setSuggestions(apiData(await browserApi.POST("/meals/recognition/photo", {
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
    const items = fields.getAll("food").map((food, index) => ({ source: "catalog" as const,
      food_id: String(food), amount: Number(fields.getAll("amount")[index]),
    }));
    void run(async () => {
      setDraft(apiData(await browserApi.POST("/meals/drafts", { body: { day, items } })));
    });
  }

  // nnkienn: xác nhận cùng mã bản nháp để thao tác có thể gửi lại an toàn
  function confirm(meal: Meal) {
    void run(async () => {
      apiData(await browserApi.PUT("/meals/{meal_id}/confirmation", { params: { path: { meal_id: meal.id } } }));
      setDraft(undefined);
      setSuggestions(undefined);
      setMessage(copy.mealSaved);
      composer.current?.close();
      if (offset === 0) await load();
      else setOffset(0);
    });
  }

  // nnkienn: xác nhận xóa bữa đã ghi, cho hủy nháp ngay từ màn xem trước
  function remove(meal: Meal) {
    if (meal.id !== draft?.id && !window.confirm(copy.confirmDelete)) return;
    void run(async () => {
      apiData(await browserApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id: meal.id } } }));
      if (draft?.id === meal.id) setDraft(undefined);
      else if (offset > 0 && (history ?? daily)?.meals.length === 1) setOffset(current => current - pageSize);
      else await load();
      if (editing?.id === meal.id) setEditing(undefined);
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

  const log = daily ?? history;
  const gram = t.plan.gram;
  return <>
    <NutritionSummary title={copy.summary} meals={log} loading={!log && !loadError}>
      {loadError && <div className="flow"><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></div>}
    </NutritionSummary>
    <section className="fit-nutrition-card fit-nutrition-meals" id="meal-entry" hidden={!mealsVisible} tabIndex={-1} aria-labelledby="meals-title">
    <header className="fit-nutrition-section-heading">
      <h2 id="meals-title">{copy.meals}</h2>
      {log && <span className="fit-nutrition-count"><span className="sr-only">{copy.savedMeals}: </span>{number.format(log.total)}</span>}
    </header>
    <button type="button" className="button" data-entry-open aria-haspopup="dialog" disabled={busy}
      onClick={() => { setError(""); if (!composer.current?.open) composer.current?.showModal(); }}>
      <span aria-hidden="true">+</span> {copy.logMeal}
    </button>
    <dialog className="fit-weight-dialog" ref={composer} aria-labelledby="meal-dialog-title"
      onCancel={event => { if (busy || draft) event.preventDefault(); }}>
      <header className="fit-weight-dialog-heading">
        <h2 id="meal-dialog-title">{copy.logMeal}</h2>
        <button type="button" className="secondary icon-button" disabled={busy || !!draft} aria-label={copy.cancel}
          onClick={() => composer.current?.close()}>×</button>
      </header>
      <div className="flow fit-meal-dialog-body">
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
        <label>{copy.amount} ({gram})<input type="number" name="amount" inputMode="decimal" min="0.01" max={3000} step="any"
          defaultValue={item.amount_g ?? undefined} required disabled={busy} /></label>
      </fieldset>)}
      <button className="secondary" disabled={busy || suggestions.some(item => !item.food_id && !item.candidates?.length)}>{copy.preview}</button>
    </form> : <p className="muted">{copy.noSuggestions}</p>)}
    {draft && <div className="fit-meal-suggestion flow">
      {photo && <Notice>{copy.pendingMealPhoto}</Notice>}
      <h3>{copy.preview}</h3>
      <ul>{draft.items.map((item, index) => <li key={index}>
        {item.food.name} · {number.format(item.amount)} {copy.units[item.food.unit]} · {number.format(item.calories)} {t.plan.calorieUnit}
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
    {message && <Notice>{message}</Notice>}
    {log?.meals.length === 0 && <p className="fit-nutrition-empty">{copy.mealsEmpty}</p>}
    {log && log.meals.length > 0 && <ul className="fit-meal-history">
      {log.meals.map(meal => <li className="flow" key={meal.id}>
        <header className="fit-meal-heading">
          <time dateTime={meal.created_at}>{time.format(new Date(meal.created_at))}</time>
          <strong>{number.format(meal.calories)} <small>{t.plan.calorieUnit}</small></strong>
        </header>
        {editing?.id === meal.id ? <form className="flow" onSubmit={event => savePortions(event, meal)}>
          {meal.items.map((item, index) => <label key={index}>{item.food.name} ({copy.units[item.food.unit]})
            <input type="number" name="amount" inputMode="decimal" defaultValue={item.amount} min="0.01" max={3000} step="any" required disabled={busy} />
          </label>)}
          <div className="actions">
            <button className="button" disabled={busy}>{copy.save}</button>
            <button className="secondary" type="button" onClick={() => setEditing(undefined)} disabled={busy}>{copy.cancel}</button>
          </div>
        </form> : <>
          <ul className="fit-nutrition-log">{meal.items.map((item, index) => <li key={index}>
            <span>{item.food.name}</span>
            <span>{number.format(item.amount)} {copy.units[item.food.unit]} · {number.format(item.calories)} {t.plan.calorieUnit}</span>
          </li>)}</ul>
          <div className="actions">
            <button className="secondary" onClick={() => setEditing(meal)} disabled={busy}>{copy.edit}</button>
            <button className="danger-button" onClick={() => remove(meal)} disabled={busy}>{copy.remove}</button>
          </div>
        </>}
      </li>)}
    </ul>}
    {log && (offset > 0 || offset + log.meals.length < log.total) && <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => setOffset(current => current - pageSize)} disabled={busy}>{t.back}</button>}
      {offset + pageSize < log.total && <button className="secondary" onClick={() => setOffset(current => current + pageSize)} disabled={busy}>{copy.more}</button>}
    </div>}
    </section>
  </>;
}
