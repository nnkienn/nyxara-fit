import { useState } from "react";
import { apiData, photoRange, recognizedItem, servingText, type DraftItem, type MealItemDisplay, type MealSuggestion, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { OtherDish } from "./dish-picker";
import { PortionField } from "./portion-field";

type Choice = Parameters<typeof recognizedItem>[0];

// nnkienn: cho đổi món từ ảnh bằng một lần bấm rồi chọn khẩu phần trước khi lập nháp
export function MealRecognition({ suggestions, busy, onPreview, photoReviewId }: {
  suggestions: MealSuggestion[]; busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[], sharedItems?: string[]) => void;
  photoReviewId?: string;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [share, setShare] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<Choice[]>(() => suggestions.map(item => ({
    suggestion: item, id: item.food_id ?? "",
    amount: String(item.photo?.selection?.quantity ??
      ((item.dish_id || item.recipe_id ? item.quantity : item.amount_g) ?? "")),
    portion: item.portions?.find(part => part.size === item.size && part.unit === item.unit),
  })));

  // nnkienn: đổi đúng lựa chọn đang xem, giữ các món còn lại trong cùng bữa
  function choose(index: number, values: Partial<Choice>) {
    setChoices(current => current.map((item, position) => position === index ? { ...item, ...values } : item));
  }

  // nnkienn: áp thay đổi vào đúng món và chỉ hiện số mới khi máy chủ trả kết quả
  async function revise(index: number, selection: components["schemas"]["DishSelection"]) {
    const photo = choices[index].suggestion.photo;
    if (!photoReviewId || !photo || adjusting || busy) return;
    setAdjusting(true);
    setError("");
    try {
      const suggestion = apiData(await browserApi.POST("/meals/log/photo/portion", {
        body: { photo_review_id: photoReviewId, photo_item_id: photo.item_id, selection },
      }));
      choose(index, { suggestion, picked: undefined, amount: String(selection.quantity) });
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setAdjusting(false);
    }
  }

  const kept = choices.filter(choice => !choice.skipped);
  const selected = kept.map(choice => {
    const { recipe_id, name } = choice.suggestion;
    if (!recipe_id) return recognizedItem(choice, t.plan.gram);
    const quantity = Number(choice.amount);
    if (!(quantity > 0 && quantity <= 20)) return;
    return { item: { source: "recipe" as const, recipe_id, quantity },
      display: { name, amount: quantity, unit: copy.units.serving } };
  });
  if (!selected.length) return <p className="muted">{suggestions.length ? t.nutrition.allSkipped : copy.noSuggestions}</p>;
  return <div className="flow">
    {error && <Notice status="alert">{error}</Notice>}
    {choices.map(({ suggestion: item, dish, portion, amount, id, picked, skipped }, index) => {
      if (skipped) return null;
      const portions = dish?.portions ?? item.portions ?? [];
      const other = !item.recipe_id && !item.dish_id && !item.food_id;
      const photo = item.photo;
      const range = photoRange(item, t, locale);
      return <fieldset className="fit-meal-suggestion flow" key={index} disabled={busy || adjusting}>
        <legend>{dish?.name_vi ?? item.name}</legend>
        {photo?.question && <p>{t.nutrition.photo.questions[photo.question]}</p>}
        {photo && other && !picked && !!item.alternatives?.length && <p className="fit-photo-next">{t.nutrition.photo.tap}</p>}
        {photo && item.dish_id && <p className="fit-photo-next">{t.nutrition.photo.ready}</p>}
        {range && <p aria-live="polite">{range}</p>}
        {!!item.alternatives?.length && <div className={photo ? "fit-photo-picks" : "actions"} role="group" aria-label={t.nutrition.alternatives}>
          {!photo && <button className="secondary" type="button" aria-pressed={!dish}
            onClick={() => choose(index, { dish: undefined, portion: undefined,
              amount: other ? String(item.amount_g ?? "") : amount })}>{item.name}</button>}
          {item.alternatives.map(option => <button className={photo ? "button" : "secondary"} key={option.id} type="button"
            aria-pressed={dish?.id === option.id} onClick={() => photo ? void revise(index, {
              dish_id: option.id, size: "medium", quantity: item.quantity ?? 1, portion_factor: 1,
            }) : choose(index, {
              dish: option, portion: undefined, picked: undefined, amount: other && !dish ? String(item.quantity ?? "") : amount,
            })}>{photo ? t.nutrition.photo.yes.replace("{name}", option.name_vi) : option.name_vi}</button>)}
        </div>}
        {item.recipe_id ? <label>{t.recipes.quantity}
          <input type="number" min=".01" max="20" step="any" required value={amount}
            onChange={event => choose(index, { amount: event.target.value })} />
        </label> : photo && item.dish_id ? <PhotoPortionControls key={item.dish_id} item={item}
          quantity={amount} onQuantity={amount => choose(index, { amount })}
          onChange={selection => void revise(index, selection)} /> : dish || item.dish_id ? <>
          <p className="muted">{t.nutrition.estimate}</p>
          {portions.map(part => <label className="check" key={part.unit + part.size}>
            <input type="radio" name={`part-${index}`} checked={portion === part}
              onChange={() => choose(index, { portion: part })} />
            {servingText(part, t, locale)}
          </label>)}
          <label>{copy.amount}<input type="number" name="amount" min=".01" max="100" step="any"
            required value={amount} onChange={event => choose(index, { amount: event.target.value })} /></label>
          {portions.length > 0 && <p className="muted">{t.nutrition.catalogSource}</p>}
        </> : picked ? <>
          <p>{picked.display.name} · {picked.display.amount} {picked.display.unit}</p>
          <button className="secondary" type="button" onClick={() => choose(index, { picked: undefined })}>{copy.edit}</button>
        </> : <>
          {other && !photo && !!item.candidates?.length && <fieldset className="fit-photo-picks">
            <legend>{copy.selectFood}</legend>
            {item.candidates.map(candidate => <label className="check" key={candidate.id}>
              <input type="radio" name={`food-${index}`} checked={id === candidate.id}
                onChange={() => choose(index, { id: candidate.id })} />
              {candidate.label.name}
            </label>)}
          </fieldset>}
          {item.portion_text && <p className="muted">{item.portion_text}</p>}
          {id && <PortionField label={`${copy.amount} (${t.plan.gram})`} unit={t.plan.gram} base={item.amount_g ?? 100}
            value={amount} onChange={amount => choose(index, { amount })} disabled={busy} />}
        </>}
        {photo && other && !picked && !!item.alternatives?.length && <p className="muted">{t.nutrition.photo.miss}</p>}
        {other && !dish && !picked && (photo ? (item.alternatives?.length ? <details className="fit-photo-more">
          <summary>{t.nutrition.search}</summary>
          <OtherDish name="" busy={busy || adjusting}
            photo={photoReviewId ? { photo_review_id: photoReviewId, photo_item_id: photo.item_id } : undefined}
            onStart={() => choose(index, { id: "" })}
            onDish={id => void revise(index, { dish_id: id, size: "medium", quantity: item.quantity ?? 1, portion_factor: 1 })}
            onPick={(pickedItem, display) => choose(index, { picked: { item: pickedItem, display } })} />
        </details> : <OtherDish name={item.name} busy={busy || adjusting}
          photo={photoReviewId ? { photo_review_id: photoReviewId, photo_item_id: photo.item_id } : undefined}
          onStart={() => choose(index, { id: "" })}
          onDish={id => void revise(index, { dish_id: id, size: "medium", quantity: item.quantity ?? 1, portion_factor: 1 })}
          onPick={(pickedItem, display) => choose(index, { picked: { item: pickedItem, display } })} />)
          : <details className="fit-photo-more" open={!item.candidates?.length}>
            <summary>{copy.more}</summary>
            <OtherDish name={item.name} busy={busy || adjusting}
              onStart={() => choose(index, { id: "" })}
              onPick={(item, display) => choose(index, { picked: { item, display } })} />
            <button type="button" className="secondary"
              onClick={() => choose(index, { skipped: true })}>{t.nutrition.skipDish}</button>
          </details>)}
        {photo && other && !picked && <button type="button" className="text-button"
          onClick={() => choose(index, { skipped: true })}>{t.nutrition.skipDish}</button>}
      </fieldset>;
    })}
    {photoReviewId && selected.every(entry => entry !== undefined) && <label className="check">
      <input type="checkbox" checked={share} disabled={busy || adjusting} onChange={event => setShare(event.target.checked)} />
      {t.feedback.corrections}
    </label>}
    {selected.every(entry => entry !== undefined) && <button type="button" className="button" disabled={busy || adjusting} onClick={() => {
      if (selected.every(entry => entry !== undefined)) onPreview(
        selected.map(entry => entry.item), selected.map(entry => entry.display),
        share ? kept.map(choice => choice.suggestion.photo!.item_id) : undefined,
      );
    }}>{copy.preview}</button>}
  </div>;
}

// nnkienn: chọn cỡ hoặc tùy chọn một chạm, hỗ trợ lượng gram đã biết
function PhotoPortionControls({ item, quantity, onQuantity, onChange }: {
  item: MealSuggestion; onChange: (selection: components["schemas"]["DishSelection"]) => void;
  quantity: string; onQuantity: (value: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const [grams, setGrams] = useState("");
  const { selection, factors, options } = item.photo ?? {};
  const name = item.dish_id;
  if (!name) return null;
  const count = Number(quantity);
  const valid = count > 0 && count <= 100;
  const size = selection?.portion_factor;
  const base = { dish_id: name, size: "medium" as const, options: selection?.options ?? [] };
  const n = new Intl.NumberFormat(locale);
  return <details className="fit-photo-more">
    <summary>{t.nutrition.photo.adjust}</summary>
    <label>{t.journal.amount}<input type="number" min=".01" max="100" step="any"
      value={quantity} onChange={event => onQuantity(event.currentTarget.value)} /></label>
    <div className="actions" role="group" aria-label={t.nutrition.size}>
      {factors?.map(factor => <button key={factor} type="button" className="secondary"
        aria-pressed={size === factor} disabled={!valid}
        onClick={() => onChange({ ...base, quantity: count, portion_factor: factor })}>
        {t.nutrition.photo.factor.replace("{factor}", n.format(factor))}
      </button>)}
    </div>
    {!!options?.length && <div className="actions" role="group" aria-label={t.nutrition.options}>
      {options.map(option => {
        const active = base.options.includes(option.id);
        return <button type="button" key={option.id} className="secondary" aria-pressed={active} disabled={!valid}
          onClick={() => onChange({ ...base, ...(selection?.grams != null
            ? { quantity: 1, grams: selection.grams } : { quantity: count, portion_factor: size ?? 1 }),
            options: active ? base.options.filter(id => id !== option.id) : [...base.options, option.id] })}>
          {option.name}
        </button>;
      })}
    </div>}
    <label>{t.nutrition.photo.measured} ({t.plan.gram})<input type="number" min=".01" max="3000" step="any"
      value={grams} onChange={event => setGrams(event.currentTarget.value)} /></label>
    <button type="button" className="secondary" disabled={!(Number(grams) > 0 && Number(grams) <= 3000)}
      onClick={() => onChange({ ...base, quantity: 1, grams: Number(grams) })}>{t.nutrition.photo.adjust}</button>
  </details>;
}
