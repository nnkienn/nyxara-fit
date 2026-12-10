import { useFitCopy } from "@/i18n/copy";
import type { DraftItem } from "@nyxara-fit/shared";

// nnkienn: nhập số trên nhãn theo khẩu phần và gửi backend tính bản xem trước
export function ManualMeal({ busy, onPreview }: { busy: boolean; onPreview: (items: DraftItem[]) => void }) {
  const { t } = useFitCopy();
  return <details className="fit-meal-suggestion">
    <summary>{t.nutrition.manual}</summary>
    <form className="flow" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get("name")).trim();
      if (name) onPreview([{
        source: "manual", unit: "serving", name,
        reference_kcal: Number(fields.get("reference_kcal")), amount: Number(fields.get("amount")),
      }]);
    }}>
      <label>{t.nutrition.query}<input name="name" required maxLength={160} disabled={busy} /></label>
      <label>{t.nutrition.referenceCalories}<input name="reference_kcal" type="number" required min="0"
        max="10000" step="any" disabled={busy} /></label>
      <label>{t.journal.amount} ({t.journal.units.serving})<input name="amount" type="number" required min=".01"
        max="3000" step="any" disabled={busy} /></label>
      <button className="secondary" disabled={busy}>{t.journal.preview}</button>
    </form>
  </details>;
}
