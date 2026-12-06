"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
const pageSize = 10;

// nnkienn: tìm món, đọc bản nháp được tính sẵn và xác nhận trước khi cộng vào ngày
export function MealJournal({ day, today }: { day: string; today: boolean }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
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
      if (!signal?.aborted) setLoadError(errorText(failure, t.error));
    }
  }, [day, offset, t.error, today]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: gom lỗi thao tác nhưng giữ trạng thái tải lịch sử riêng
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); }
    catch (failure) { setError(errorText(failure, t.error)); }
    finally { setBusy(false); }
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
  return <section className="panel flow" aria-labelledby="meals-title">
    <h2 id="meals-title">{copy.meals}</h2>
    {log && <dl className="fit-journal-metrics">
      <div><dt>{copy.consumed}</dt><dd>{number.format(log.consumed_calories)} <small>{t.plan.calorieUnit}</small></dd></div>
      {daily && <>
        <div><dt>{t.dashboard.calorieGoal}</dt><dd>{number.format(daily.calorie_target)} <small>{t.plan.calorieUnit}</small></dd></div>
        <div><dt>{copy.remaining}</dt><dd>{number.format(daily.remaining_calories)} <small>{t.plan.calorieUnit}</small></dd></div>
      </>}
    </dl>}
    {loadError && <><Notice status="alert">{loadError}</Notice><button className="secondary" onClick={() => load()}>{t.retry}</button></>}
    {!log && !loadError && <Notice>{t.loading}</Notice>}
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
      <h3>{copy.preview}</h3>
      <ul>{draft.items.map((item, index) => <li key={index}>
        {item.food.name} · {number.format(item.amount)} {gram} · {number.format(item.calories)} {t.plan.calorieUnit}
      </li>)}</ul>
      <p><strong>{number.format(draft.calories)} {t.plan.calorieUnit}</strong></p>
      <div className="actions">
        <button className="button" onClick={() => confirm(draft)} disabled={busy}>{copy.confirmMeal}</button>
        <button className="secondary" onClick={() => remove(draft)} disabled={busy}>{copy.cancel}</button>
      </div>
    </div>}
    {error && <Notice status="alert">{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {log?.meals.length === 0 && <p className="muted">{copy.mealsEmpty}</p>}
    {log && log.meals.length > 0 && <ul className="fit-meal-history">
      {log.meals.map(meal => <li className="flow" key={meal.id}>
        <header className="fit-meal-heading">
          <strong>{number.format(meal.calories)} {t.plan.calorieUnit}</strong>
          <time className="muted" dateTime={meal.created_at}>{time.format(new Date(meal.created_at))}</time>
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
          <ul>{meal.items.map((item, index) => <li key={index}>{item.food.name} · {number.format(item.amount)} {copy.units[item.food.unit]}</li>)}</ul>
          <div className="actions">
            <button className="secondary" onClick={() => setEditing(meal)} disabled={busy}>{copy.edit}</button>
            <button className="secondary" onClick={() => remove(meal)} disabled={busy}>{copy.remove}</button>
          </div>
        </>}
      </li>)}
    </ul>}
    {log && <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => setOffset(current => current - pageSize)} disabled={busy}>{t.back}</button>}
      {offset + pageSize < log.total && <button className="secondary" onClick={() => setOffset(current => current + pageSize)} disabled={busy}>{copy.more}</button>}
    </div>}
  </section>;
}
