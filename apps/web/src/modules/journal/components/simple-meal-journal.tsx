"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from "react";
import { apiData, dishItem, mealItemNutrition, quotedMealItem, type DraftItem, type components } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useRecipes } from "./recipes";
import { compressMealPhoto, useMealCapture } from "../meal-capture";
import { mealDraftItem, mealTypes, useMealActions, type MealType } from "../use-meal-actions";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];

// nnkienn: ghi bữa từng bước, giữ bản nháp máy chủ cho đến khi xác nhận thành công
export function SimpleMealJournal() {
  const { t, easy, locale } = useFitCopy();
  const copy = easy.meal;
  const meal = useMealActions(true);
  const { recipes, error: recipeError } = useRecipes();
  const [recipeId, setRecipeId] = useState("");
  const recipe = recipes?.find(row => row.id === recipeId);
  const accepted = useRef(new Set<string>());
  const [step, setStep] = useState<"type" | "method" | "text" | "review" | "confirm" | "saved" | "deleted">("type");
  const [type, setType] = useState<MealType>();
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [items, setItems] = useState<(DraftItem | undefined)[]>([]);
  const [photoReviewId, setPhotoReviewId] = useState<string>();
  const { photo, setPhoto } = useMealCapture();
  const [index, setIndex] = useState(0);
  const [entry, setEntry] = useState<Meal>();
  const [draft, setDraft] = useState<Meal>();
  const headingId = useId();
  const photoId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const cancellation = useRef<HTMLDialogElement>(null);
  const suggestion = suggestions[index];
  const choices = suggestion?.candidates ?? [];
  const reviewable = !!suggestion && (!!suggestion.recipe_id || !!suggestion.dish_id || !!suggestion.food_id || choices.length > 0);
  const currentItem = items[index];
  const chosenDish = currentItem?.source === "dish" ? currentItem : undefined;
  const chosenFood = currentItem?.source === "catalog" ? currentItem : undefined;
  const unit = suggestion?.unit;
  const initialPortion = suggestion?.portions?.findIndex(part => part.size === (chosenDish?.size ?? suggestion.size)
    && part.unit === (chosenDish?.unit ?? unit)) ?? -1;
  const title = { type: copy.choose, method: easy.mealPhoto.choose, text: copy.describe, review: copy.review, confirm: copy.confirm,
    saved: copy.saved, deleted: copy.deleted }[step];

  useEffect(() => { heading.current?.focus(); }, [step, index]);

  // nnkienn: ảnh sạch đi qua cùng API xem trước và chọn từng món
  function readPhoto(file: File) {
    void meal.run(async () => {
      let image: Blob;
      try { image = await compressMealPhoto(file); }
      catch { meal.setError(t.journal.photoInvalid); return; }
      const result = apiData(await browserApi.POST("/meals/log/photo", {
        params: { query: { meal_type: type } },
        headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
      }));
      if (result.photo_scene && result.photo_scene !== "food") {
        meal.setError(t.nutrition.photo.scenes[result.photo_scene]);
        return;
      }
      if (!result.photo_review_id) { meal.setError(copy.noMatch); return; }
      setPhotoReviewId(result.photo_review_id);
      setSuggestions(result.suggestions);
      setItems([]);
      setIndex(0);
      setStep("review");
    });
  }

  const consumePhoto = useEffectEvent((file: File) => {
    setPhoto(undefined);
    setStep("method");
    readPhoto(file);
  });
  useEffect(() => { if (photo) consumePhoto(photo); }, [photo]);

  // nnkienn: đến từng món cần xác nhận theo đúng thứ tự API trả
  function log(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhotoReviewId(undefined);
    if (recipe) {
      meal.setError("");
      setSuggestions([{ name: recipe.name, recipe_id: recipe.id, quantity: 1 }]);
      setItems([]);
      setIndex(0);
      setStep("review");
      return;
    }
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
        accepted.current = new Set();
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
    const chosen: DraftItem = suggestion.recipe_id
      ? { source: "recipe", recipe_id: suggestion.recipe_id, quantity: Number(fields.get("amount")) }
      : suggestion.dish_id && portion
      ? dishItem(suggestion.dish_id, portion, Number(fields.get("amount")))
      : mealDraftItem(fields, suggestion);
    finishChoice(chosen);
  }

  // nnkienn: giữ món đã chọn, bỏ riêng món lạ và tạo bản nháp chưa xác nhận
  function finishChoice(chosen?: DraftItem) {
    const next = [...items];
    next[index] = chosen;
    setItems(next);
    if (index + 1 < suggestions.length) { setIndex(index + 1); return; }
    void meal.run(async () => {
      accepted.current = new Set();
      const kept = next.flatMap((item, position) => item ? [{ item, position }] : []);
      if (!kept.length) { setStep("method"); return; }
      const names = kept.map(({ item, position }) => {
        const recognized = suggestions[position];
        if (item.source === "recipe") return { name: recognized.name, amount: item.quantity, unit: t.journal.units.serving };
        if (item.source === "dish") return { name: recognized.name, amount: item.quantity, unit: item.unit ?? undefined };
        if (item.source === "catalog") return {
          name: recognized.candidates?.find(candidate => candidate.id === item.food_id)?.label.name ?? recognized.name,
          amount: item.amount, unit: t.plan.gram,
        };
        return { name: recognized.name };
      });
      const share = !!photoReviewId && await meal.requestConfirmation(easy.shareEdits.ask, easy.shareEdits.yes, false,
        { cancelLabel: easy.shareEdits.no });
      const pending = await meal.write(confirm_unusual => meal.createDraft({
        share_corrections: share, photo_item_ids: share ? kept.map(({ position }) => suggestions[position].photo!.item_id) : undefined,
        items: kept.map(({ item }) => item), meal_type: type, confirm_unusual, photo_review_id: photoReviewId,
      }),
        names, accepted.current);
      if (!pending) { setIndex(0); return; }
      setDraft(pending);
      setStep("confirm");
    });
  }

  // nnkienn: xác nhận lại trên cùng bản nháp nếu phản hồi gửi về lỗi
  function save() {
    if (!draft) return;
    void meal.run(async () => {
      const saved = await meal.write(flag => meal.confirm(draft.id, flag), draft.items.map(item => ({ name: item.food.name })), accepted.current);
      if (!saved) {
        await meal.remove(draft.id);
        setDraft(undefined);
        setIndex(0);
        setStep("review");
        return;
      }
      setEntry(saved);
      setDraft(undefined);
      setStep("saved");
    });
  }

  // nnkienn: chỉ xóa khi người dùng đã xác nhận trong hộp thoại
  function remove() {
    if (!entry) return;
    void meal.run(async () => {
      await meal.remove(entry.id);
      setEntry(undefined);
      setStep("deleted");
    });
  }

  // nnkienn: trở lại bước liền trước và giữ các lựa chọn đang sửa
  function back() {
    meal.setError("");
    if (step === "text") setStep("method");
    if (step === "review") {
      if (index > 0) setIndex(index - 1);
      else setStep(photoReviewId ? "method" : "text");
    }
    if (step === "confirm" && draft) void meal.run(async () => {
      await meal.remove(draft.id);
      setDraft(undefined);
      setStep("review");
    });
  }

  const backToHome = step === "type" || step === "saved" || step === "deleted";
  return <Shell simple appChrome>
    <section className="panel narrow flow" aria-busy={meal.busy}>
      <h1 id={headingId} ref={heading} tabIndex={-1}>{title}</h1>
      {meal.error && <Notice status="alert">{meal.error}</Notice>}
      {step === "type" && <form className="flow" onSubmit={event => { event.preventDefault(); setStep("method"); }}>
        <fieldset className="flow simple-meal-type" aria-labelledby={headingId}>
          {mealTypes.map(value => <label className="check" key={value}>
            <input type="radio" name="meal-type" required checked={type === value} onChange={() => setType(value)} />
            {t.journal.mealTypes[value]}
          </label>)}
        </fieldset>
        <button className="button" disabled={meal.busy}>{t.coach.continue}</button>
      </form>}
      {step === "method" && <>
        <p>{t.journal.mealPhotoHint}</p>
        <input id={photoId} className="fit-meal-photo-input" type="file" accept="image/*" capture="environment"
          disabled={meal.busy} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) readPhoto(file);
          }} />
        <label className="secondary fit-meal-photo-label" htmlFor={photoId}>{t.journal.webMealPhoto}</label>
        <button className="button" disabled={meal.busy} onClick={() => setStep("text")}>{copy.input}</button>
      </>}
      {step === "text" && <form className="flow" onSubmit={log}>
        {recipeError && <Notice status="alert">{recipeError}</Notice>}
        {!!recipes?.length && <label>{easy.recipes.title}
          <select value={recipeId} disabled={meal.busy} onChange={event => setRecipeId(event.target.value)}>
            <option value="">{easy.recipes.other}</option>
            {recipes.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>}
        {!recipe && <label>{copy.input}
          <textarea rows={2} required maxLength={800} value={text} placeholder={copy.example}
            disabled={meal.busy} onChange={event => setText(event.target.value)} />
        </label>}
        <button className="button" disabled={meal.busy} aria-disabled={meal.busy || undefined} aria-busy={meal.busy || undefined}>{t.journal.logMeal}</button>
      </form>}
      {step === "review" && (photoReviewId && suggestion?.photo
        ? <SimplePhotoReview key={suggestion.photo.item_id} suggestion={suggestion} reviewId={photoReviewId}
          meal={meal} onChoose={finishChoice} /> : reviewable ? <form className="flow" key={index} onSubmit={chooseItem}>
        <p><strong>{suggestion.name}</strong></p>
        {suggestion.portion_text && <p>{suggestion.portion_text}</p>}
        {suggestion.recipe_id ? null : suggestion.dish_id ? <label>{t.nutrition.size}<select name="portion" required defaultValue={initialPortion < 0 ? "" : initialPortion}>
          <option value="" disabled>{t.choose}</option>
          {suggestion.portions?.map((part, position) => <option key={part.unit + part.size} value={position}>
            {part.unit} {t.nutrition.sizes[part.size]}
          </option>)}
        </select></label> : suggestion.food_id ? <input type="hidden" name="food" value={suggestion.food_id} />
          : <label>{copy.select}<select name="food" required defaultValue={chosenFood?.food_id ?? ""}>
            <option value="" disabled>{t.choose}</option>
            {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label.name}</option>)}
          </select></label>}
        <label>{suggestion.recipe_id ? easy.recipes.quantity : copy.amount}<input name="amount" type="number" inputMode="decimal" min="0.01" max={suggestion.recipe_id ? 20 : suggestion.dish_id ? 100 : 3000}
          step="any" required defaultValue={suggestion.recipe_id
            ? currentItem?.source === "recipe" ? currentItem.quantity : suggestion.quantity ?? undefined
            : suggestion.dish_id
            ? chosenDish?.quantity ?? (initialPortion >= 0 ? suggestion.quantity ?? undefined : undefined)
            : chosenFood?.amount ?? suggestion.amount_g ?? undefined} /></label>
        <button className="button">{t.coach.continue}</button>
      </form> : <p>{copy.noMatch}</p>)}
      {step === "confirm" && draft && <>
        <p>{draft.items.map(item => `${item.food.name} · ${item.amount} ${t.journal.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, locale, true).source}`).join(", ")}</p>
        <p>{copy.confirmHint}</p>
        <button className="button" disabled={meal.busy} onClick={save}>{meal.busy ? t.loading : t.journal.save}</button>
      </>}
      {step === "saved" && entry && <>
        <p>{entry.items.map(item => `${item.food.name} · ${item.amount} ${t.journal.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, locale, true).source}`).join(", ")}</p>
        <button className="secondary" aria-haspopup="dialog" disabled={meal.busy}
          onClick={() => cancellation.current?.showModal()}>{copy.cancel}</button>
      </>}
      {backToHome ? <Link className="back" href="/app">{easy.back}</Link>
        : step !== "method" && !(step === "review" && photoReviewId) &&
          <button className="back" type="button" disabled={meal.busy} onClick={back}>{easy.back}</button>}
      {meal.confirmation}
      <ConfirmDialog dialog={cancellation} title={copy.cancel} description={copy.confirmCancel} confirm={copy.cancel} onConfirm={remove} />
    </section>
  </Shell>;
}

// nnkienn: giữ màn ảnh đơn giản với một câu hỏi và hai lựa chọn mỗi bước
function SimplePhotoReview({ suggestion, reviewId, meal, onChoose }: {
  suggestion: Suggestion; reviewId: string; meal: ReturnType<typeof useMealActions>; onChoose: (item?: DraftItem) => void;
}) {
  const { t, easy, locale } = useFitCopy();
  const [preview, setPreview] = useState(suggestion);
  const [quote, setQuote] = useState<components["schemas"]["NutritionQuote"]>();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const photo = preview.photo;
  const item = quote?.item;
  const portion = item?.amount ?? preview.amount_g;
  const grams = Number(amount);
  const selected = item && quote ? quotedMealItem(quote, item.amount)
    : photo?.selection ? { ...photo.selection, source: "dish" as const } : undefined;
  const alternative = !editing && preview.dish_id && photo?.question === "identity" ? preview.alternatives?.[0] : undefined;
  const question = editing ? t.nutrition.photo.questions.portion
    : photo?.question && !quote ? t.nutrition.photo.questions[photo.question] : easy.mealPhoto.review;

  // nnkienn: sửa gram hoặc ước tính từ đúng ảnh trước khi chọn lượng
  function refresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) return;
    const address = { photo_review_id: reviewId, photo_item_id: photo.item_id };
    void meal.run(async () => {
      if (preview.dish_id) {
        setPreview(apiData(await browserApi.POST("/meals/log/photo/portion", {
          body: { ...address, selection: {
            dish_id: preview.dish_id, size: "medium", quantity: 1, grams, options: photo.selection?.options,
          } },
        })));
      } else {
        const result = apiData(await browserApi.POST("/meals/estimate", {
          body: { ...address, amount: editing ? grams : undefined },
        }));
        if (!result.item) { meal.setError(result.message ?? easy.meal.noMatch); return; }
        setQuote(result);
      }
      setEditing(false);
    });
  }

  // nnkienn: đổi món đang hỏi bằng ứng viên có sẵn rồi xem lại lượng
  function chooseAlternative() {
    if (!photo || !alternative) return;
    void meal.run(async () => {
      setPreview(apiData(await browserApi.POST("/meals/log/photo/portion", {
        body: { photo_review_id: reviewId, photo_item_id: photo.item_id, selection: {
          dish_id: alternative.id, size: "medium", quantity: preview.quantity ?? 1, portion_factor: 1,
        } },
      })));
      setQuote(undefined);
    });
  }

  return <form className="flow" onSubmit={refresh}>
    <p>{preview.name}{portion == null ? "" : ` · ${new Intl.NumberFormat(locale).format(portion)} ${t.plan.gram}`}</p>
    <p>{question}</p>
    {editing && <label>{easy.meal.amount}<input type="number" inputMode="decimal" min=".01" max="3000"
      step="any" required value={amount} onChange={event => setAmount(event.currentTarget.value)} /></label>}
    {editing || (!selected && !preview.dish_id)
      ? <button className="button" disabled={meal.busy}>{editing ? t.coach.continue : easy.mealPhoto.estimate}</button>
      : <button type="button" className="button" disabled={meal.busy} onClick={() => selected
        ? onChoose(selected) : setEditing(true)}>{selected ? easy.mealPhoto.use : easy.mealPhoto.edit}</button>}
    <button type="button" className="secondary" disabled={meal.busy}
      onClick={() => alternative ? chooseAlternative() : editing ? setEditing(false) : selected ? setEditing(true) : onChoose()}>
      {alternative?.name_vi ?? (editing ? easy.back : selected ? easy.mealPhoto.edit : easy.mealPhoto.skip)}
    </button>
  </form>;
}
