import { useState } from "react";
import { dishItem, recognizedItem, servingText, type Dish, type DishServing, type DraftItem, type MealItemDisplay, type MealSuggestion } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";
import { PortionField } from "./portion-field";

type Choice = { dish?: Dish; portion?: DishServing };

// nnkienn: cho đổi món từ ảnh bằng một lần bấm rồi chọn khẩu phần trước khi lập nháp
export function MealRecognition({ suggestions, busy, onPreview }: {
  suggestions: MealSuggestion[]; busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [choices, setChoices] = useState<Choice[]>(() => suggestions.map(item => ({
    portion: item.portions?.find(part => part.size === item.size && part.unit === item.unit),
  })));

  // nnkienn: đổi đúng lựa chọn đang xem, giữ các món còn lại trong cùng bữa
  function choose(index: number, choice: Choice) {
    setChoices(current => current.map((item, position) => position === index ? choice : item));
  }

  if (!suggestions.length) return <p className="muted">{copy.noSuggestions}</p>;
  const doseMissing = suggestions.some((item, index) =>
    item.dish_id || item.alternatives?.length
      ? !choices[index]?.portion
      : !item.food_id && !item.candidates?.length);

  return <form className="flow" onSubmit={event => {
    event.preventDefault();
    if (doseMissing) return;
    const fields = new FormData(event.currentTarget);
    const amounts = fields.getAll("amount");
    const items = suggestions.map((item, index) => {
      const { dish, portion } = choices[index];
      return portion ? dishItem(dish?.id ?? item.dish_id!, portion, Number(amounts[index]))
        : recognizedItem(item, String(fields.get(`food-${index}`)), Number(amounts[index]));
    });
    onPreview(items, suggestions.map((item, index) => {
      const choice = choices[index];
      const selected = item.candidates?.find(food => food.id === fields.get(`food-${index}`));
      return { name: choice.dish?.name_vi ?? selected?.label.name ?? item.name,
        amount: Number(amounts[index]), unit: choice.portion?.unit ?? t.plan.gram };
    }));
  }}>
    {suggestions.map((item, index) => {
      const choice = choices[index];
      const portions = choice.dish?.portions ?? item.portions ?? [];
      const dishMatch = !!item.dish_id || !!item.alternatives?.length;
      return <fieldset className="fit-meal-suggestion flow" key={index} disabled={busy}>
        <legend>{choice.dish?.name_vi ?? item.name}</legend>
        {!!item.alternatives?.length && <div className="actions" role="group" aria-label={t.nutrition.alternatives}>
          <button className="secondary" type="button" aria-pressed={!choice.dish} onClick={() => choose(index, {})}>{item.name}</button>
          {item.alternatives.map(dish => <button className="secondary" key={dish.id} type="button"
            aria-pressed={choice.dish?.id === dish.id} onClick={() => choose(index, { dish })}>{dish.name_vi}</button>)}
        </div>}
        {dishMatch ? <>
          <p className="muted">{t.nutrition.estimate}</p>
          {portions.map(part => <label className="check" key={part.unit + part.size}>
            <input type="radio" name={`part-${index}`} checked={choice.portion === part}
              onChange={() => choose(index, { ...choice, portion: part })} />
            {servingText(part, t, locale)}
          </label>)}
          <label>{copy.amount}<input type="number" name="amount" min=".01" max="100" step="any"
            required defaultValue={item.quantity ?? undefined} /></label>
          {portions.length > 0 && <p className="muted">{t.nutrition.catalogSource}</p>}
        </> : <>
          {item.food_id ? <input type="hidden" name={`food-${index}`} value={item.food_id} />
            : <label>{copy.selectFood}<select name={`food-${index}`} required defaultValue="">
              <option value="" disabled>{t.choose}</option>
              {item.candidates?.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.label.name}</option>)}
            </select></label>}
          {!item.food_id && !item.candidates?.length && <p className="muted">{copy.noSuggestions}</p>}
          {item.portion_text && <p className="muted">{item.portion_text}</p>}
          <PortionField label={`${copy.amount} (${t.plan.gram})`} unit={t.plan.gram} base={item.amount_g ?? 100}
            initial={item.amount_g ?? undefined} disabled={busy} />
        </>}
      </fieldset>;
    })}
    <button className="secondary" disabled={busy || doseMissing}>{copy.preview}</button>
  </form>;
}
