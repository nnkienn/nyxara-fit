"use client";

import { useState } from "react";
import { useFitCopy } from "@/i18n/copy";

const portionSteps = [0.5, 1, 1.5, 2];

// nnkienn: ô khẩu phần kèm nút chọn nhanh ½–2 lần lượng gợi ý, calo vẫn do backend tính khi xem trước
export function PortionField({ label, unit, base, initial, disabled, value, onChange }: {
  label: string; unit: string; base: number; initial?: number; disabled: boolean; value?: string; onChange?: (amount: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const number = new Intl.NumberFormat(locale);
  const [localAmount, setLocalAmount] = useState(String(initial ?? ""));
  const amount = value ?? localAmount;
  const setAmount = onChange ?? setLocalAmount;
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
