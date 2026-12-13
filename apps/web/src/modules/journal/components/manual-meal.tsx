import { useEffect, useRef } from "react";
import { useFitCopy } from "@/i18n/copy";
import type { DraftItem, MealItemDisplay } from "@nyxara-fit/shared";

// nnkienn: nhập số trên nhãn theo khẩu phần và gửi backend tính bản xem trước
export function ManualMeal({ busy, onPreview, suggestedName, inMeal }: {
  busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void; suggestedName?: string; inMeal?: boolean;
}) {
  const { t } = useFitCopy();
  const details = useRef<HTMLDetailsElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!suggestedName || !details.current || !nameInput.current) return;
    details.current.open = true;
    nameInput.current.value = suggestedName;
    nameInput.current.focus();
  }, [suggestedName]);
  return <details className="fit-meal-suggestion" ref={details}>
    <summary>{t.nutrition.manual}</summary>
    <form className="flow" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get("name")).trim();
      const amount = Number(fields.get("amount"));
      if (name) onPreview([{
        source: "manual", unit: "serving", name,
        reference_kcal: Number(fields.get("reference_kcal")), amount,
      }], [{ name, amount, unit: t.journal.units.serving }]);
    }}>
      <label>{t.nutrition.query}<input ref={nameInput} name="name" required maxLength={160} disabled={busy} /></label>
      <label>{t.nutrition.referenceCalories}<input name="reference_kcal" type="number" required min="0"
        max="10000" step="any" disabled={busy} /></label>
      <label>{t.journal.amount} ({t.journal.units.serving})<input name="amount" type="number" required min=".01"
        max="3000" step="any" disabled={busy} /></label>
      <button className="secondary" disabled={busy}>{inMeal ? t.nutrition.addToMeal : t.journal.preview}</button>
    </form>
  </details>;
}
