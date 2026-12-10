"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { dishItem, type DraftItem, type components } from "@nyxara-fit/shared";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { mealDraftItem, mealTypes, useMealActions, type MealType } from "../use-meal-actions";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];

// nnkienn: ghi bữa từng bước, giữ bản nháp máy chủ cho đến khi xác nhận thành công
export function SimpleMealJournal() {
  const { t, easy } = useFitCopy();
  const copy = easy.meal;
  const meal = useMealActions();
  const [step, setStep] = useState<"type" | "text" | "review" | "confirm" | "saved" | "deleted">("type");
  const [type, setType] = useState<MealType>();
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [index, setIndex] = useState(0);
  const [entry, setEntry] = useState<Meal>();
  const [draft, setDraft] = useState<Meal>();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const cancellation = useRef<HTMLDialogElement>(null);
  const suggestion = suggestions[index];
  const choices = suggestion?.candidates ?? [];
  const reviewable = !!suggestion && (!!suggestion.food_id || choices.length > 0);
  const currentItem = items[index];
  const chosenDish = currentItem?.source === "dish" ? currentItem : undefined;
  const chosenFood = currentItem?.source === "catalog" ? currentItem : undefined;
  const unit = suggestion?.unit;
  const initialPortion = suggestion?.portions?.findIndex(part => part.size === (chosenDish?.size ?? suggestion.size)
    && part.unit === (chosenDish?.unit ?? unit)) ?? -1;
  const title = { type: copy.choose, text: copy.describe, review: copy.review, confirm: copy.confirm,
    saved: copy.saved, deleted: copy.deleted }[step];

  useEffect(() => { heading.current?.focus(); }, [step, index]);

  // nnkienn: đến từng món cần xác nhận theo đúng thứ tự API trả
  function log(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!type || !text.trim()) {
      meal.setError(copy.required);
      return;
    }
    void meal.run(async () => {
      const result = await meal.log({ text: text.trim(), meal_type: type });
      if (result.status === "saved" && result.meal) {
        setEntry(result.meal);
        setStep("saved");
      } else if (result.status === "review") {
        setSuggestions(result.suggestions);
        setItems([]);
        setIndex(0);
        setStep("review");
      } else {
        meal.setError(t.error);
      }
    });
  }

  // nnkienn: lưu lựa chọn của món hiện tại trước khi sang món kế hoặc bước xác nhận
  function chooseItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const portion = suggestion.portions?.[Number(fields.get("portion"))];
    const chosen = suggestion.dish_id && portion
      ? dishItem(suggestion.dish_id, portion, Number(fields.get("amount")))
      : mealDraftItem(fields, suggestion);
    setItems(current => {
      const next = [...current];
      next[index] = chosen;
      return next;
    });
    if (index + 1 === suggestions.length) setStep("confirm");
    else setIndex(index + 1);
  }

  // nnkienn: xác nhận lại trên cùng bản nháp nếu phản hồi gửi về lỗi
  function save() {
    void meal.run(async () => {
      const pending = draft ?? await meal.createDraft({ items, meal_type: type });
      setDraft(pending);
      setEntry(await meal.confirm(pending.id));
      setDraft(undefined);
      setStep("saved");
    });
  }

  // nnkienn: chỉ xóa khi người dùng đã xác nhận trong hộp thoại
  function remove() {
    const target = entry ?? draft;
    if (!target) return;
    void meal.run(async () => {
      await meal.remove(target.id);
      setEntry(undefined);
      setDraft(undefined);
      setStep("deleted");
    });
  }

  // nnkienn: trở lại bước liền trước và giữ các lựa chọn đang sửa
  function back() {
    meal.setError("");
    if (step === "text") setStep("type");
    if (step === "review") {
      if (index > 0) setIndex(index - 1);
      else setStep("text");
    }
    if (step === "confirm") {
      if (draft) cancellation.current?.showModal();
      else setStep("review");
    }
  }

  const backToHome = step === "type" || step === "saved" || step === "deleted";
  return <Shell simple appChrome>
    <section className="panel narrow flow" aria-busy={meal.busy}>
      <h1 id={headingId} ref={heading} tabIndex={-1}>{title}</h1>
      {meal.error && <Notice status="alert">{meal.error}</Notice>}
      {step === "type" && <form className="flow" onSubmit={event => { event.preventDefault(); setStep("text"); }}>
        <fieldset className="flow simple-meal-type" aria-labelledby={headingId}>
          {mealTypes.map(value => <label className="check" key={value}>
            <input type="radio" name="meal-type" required checked={type === value} onChange={() => setType(value)} />
            {t.journal.mealTypes[value]}
          </label>)}
        </fieldset>
        <button className="button">{t.coach.continue}</button>
      </form>}
      {step === "text" && <form className="flow" onSubmit={log}>
        <label>{copy.input}
          <textarea rows={2} required maxLength={800} value={text} placeholder={copy.example}
            disabled={meal.busy} onChange={event => setText(event.target.value)} />
        </label>
        <button className="button" disabled={meal.busy} aria-disabled={meal.busy || undefined} aria-busy={meal.busy || undefined}>{t.journal.logMeal}</button>
      </form>}
      {step === "review" && (reviewable ? <form className="flow" key={index} onSubmit={chooseItem}>
        <p><strong>{suggestion.name}</strong></p>
        {suggestion.portion_text && <p>{suggestion.portion_text}</p>}
        {suggestion.dish_id ? <label>{t.nutrition.size}<select name="portion" required defaultValue={initialPortion < 0 ? "" : initialPortion}>
          <option value="" disabled>{t.choose}</option>
          {suggestion.portions?.map((part, position) => <option key={part.unit + part.size} value={position}>
            {part.unit} {t.nutrition.sizes[part.size]}
          </option>)}
        </select></label> : suggestion.food_id ? <input type="hidden" name="food" value={suggestion.food_id} />
          : <label>{copy.select}<select name="food" required defaultValue={chosenFood?.food_id ?? ""}>
            <option value="" disabled>{t.choose}</option>
            {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label.name}</option>)}
          </select></label>}
        <label>{copy.amount}<input name="amount" type="number" inputMode="decimal" min="0.01" max={suggestion.dish_id ? 100 : 3000}
          step="any" required defaultValue={suggestion.dish_id
            ? chosenDish?.quantity ?? (initialPortion >= 0 ? suggestion.quantity ?? undefined : undefined)
            : chosenFood?.amount ?? suggestion.amount_g ?? undefined} /></label>
        <button className="button">{t.coach.continue}</button>
      </form> : <p>{copy.noMatch}</p>)}
      {step === "confirm" && <>
        <p>{copy.confirmHint}</p>
        <button className="button" disabled={meal.busy} onClick={save}>{meal.busy ? t.loading : t.journal.save}</button>
      </>}
      {step === "saved" && entry && <>
        <p>{entry.items.map(item => item.food.name).join(", ")}</p>
        <button className="secondary" aria-haspopup="dialog" disabled={meal.busy}
          onClick={() => cancellation.current?.showModal()}>{copy.cancel}</button>
      </>}
      {backToHome ? <Link className="back" href="/app">{easy.back}</Link>
        : <button className="back" type="button" disabled={meal.busy} onClick={back}>{easy.back}</button>}
      <ConfirmDialog dialog={cancellation} title={copy.cancel} description={copy.confirmCancel} confirm={copy.cancel} onConfirm={remove} />
    </section>
  </Shell>;
}
