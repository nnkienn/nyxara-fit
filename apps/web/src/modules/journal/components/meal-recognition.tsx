import { useState } from "react";
import { recognizedItem, servingText, type DraftItem, type MealItemDisplay, type MealSuggestion } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";
import { OtherDish } from "./dish-picker";
import { PortionField } from "./portion-field";

type Choice = Parameters<typeof recognizedItem>[0];

// nnkienn: cho đổi món từ ảnh bằng một lần bấm rồi chọn khẩu phần trước khi lập nháp
export function MealRecognition({ suggestions, busy, onPreview }: {
  suggestions: MealSuggestion[]; busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [choices, setChoices] = useState<Choice[]>(() => suggestions.map(item => ({
    suggestion: item, id: item.food_id ?? "",
    amount: String((item.dish_id || item.recipe_id ? item.quantity : item.amount_g) ?? ""),
    portion: item.portions?.find(part => part.size === item.size && part.unit === item.unit),
  })));

  // nnkienn: đổi đúng lựa chọn đang xem, giữ các món còn lại trong cùng bữa
  function choose(index: number, values: Partial<Choice>) {
    setChoices(current => current.map((item, position) => position === index ? { ...item, ...values } : item));
  }

  const selected = choices.filter(choice => !choice.skipped).map(choice => {
    const { recipe_id, name } = choice.suggestion;
    if (!recipe_id) return recognizedItem(choice, t.plan.gram);
    const quantity = Number(choice.amount);
    if (!(quantity > 0 && quantity <= 20)) return;
    return { item: { source: "recipe" as const, recipe_id, quantity },
      display: { name, amount: quantity, unit: copy.units.serving } };
  });
  if (!selected.length) return <p className="muted">{suggestions.length ? t.nutrition.allSkipped : copy.noSuggestions}</p>;
  return <div className="flow">
    {choices.map(({ suggestion: item, dish, portion, amount, id, picked, skipped }, index) => {
      if (skipped) return null;
      const portions = dish?.portions ?? item.portions ?? [];
      const other = !item.recipe_id && !item.dish_id && !item.food_id;
      return <fieldset className="fit-meal-suggestion flow" key={index} disabled={busy}>
        <legend>{dish?.name_vi ?? item.name}</legend>
        {!!item.alternatives?.length && <div className="actions" role="group" aria-label={t.nutrition.alternatives}>
          <button className="secondary" type="button" aria-pressed={!dish}
            onClick={() => choose(index, { dish: undefined, portion: undefined,
              amount: other ? String(item.amount_g ?? "") : amount })}>{item.name}</button>
          {item.alternatives.map(option => <button className="secondary" key={option.id} type="button"
            aria-pressed={dish?.id === option.id} onClick={() => choose(index, {
              dish: option, portion: undefined, picked: undefined, amount: other && !dish ? String(item.quantity ?? "") : amount,
            })}>{option.name_vi}</button>)}
        </div>}
        {item.recipe_id ? <label>{t.recipes.quantity}
          <input type="number" min=".01" max="20" step="any" required value={amount}
            onChange={event => choose(index, { amount: event.target.value })} />
        </label> : dish || item.dish_id ? <>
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
          {other && !!item.candidates?.length && <label>{copy.selectFood}<select value={id}
            onChange={event => choose(index, { id: event.target.value })}>
            <option value="">{t.choose}</option>
            {item.candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.label.name}</option>)}
          </select></label>}
          {item.portion_text && <p className="muted">{item.portion_text}</p>}
          {id && <PortionField label={`${copy.amount} (${t.plan.gram})`} unit={t.plan.gram} base={item.amount_g ?? 100}
            value={amount} onChange={amount => choose(index, { amount })} disabled={busy} />}
        </>}
        {other && !dish && <div hidden={!!picked}>
          <OtherDish name={item.name} busy={busy} onStart={() => choose(index, { id: "" })}
            onPick={(item, display) => choose(index, { picked: { item, display } })} />
        </div>}
        {other && <button type="button" className="secondary"
          onClick={() => choose(index, { skipped: true })}>{t.nutrition.skipDish}</button>}
      </fieldset>;
    })}
    <button type="button" className="secondary" disabled={busy || selected.includes(undefined)} onClick={() => {
      if (selected.every(entry => entry !== undefined)) onPreview(selected.map(entry => entry.item), selected.map(entry => entry.display));
    }}>{copy.preview}</button>
  </div>;
}
