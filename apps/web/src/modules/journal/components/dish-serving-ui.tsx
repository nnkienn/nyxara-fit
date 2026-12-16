"use client";

import { useId } from "react";
import type { DishServing } from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

const quantityPresets = [0.5, 1, 1.5, 2];

// nnkienn: viết hoa chữ cái đầu đơn vị khẩu phần (ví dụ "đĩa" -> "Đĩa")
function formatServingTitle(part: DishServing, sizeLabel: string) {
  const unit = part.unit ? part.unit.charAt(0).toUpperCase() + part.unit.slice(1) : "";
  return unit ? `${unit} ${sizeLabel}` : sizeLabel;
}

// nnkienn: thẻ tóm tắt năng lượng và 3 chất cho 1 khẩu phần từ số liệu backend
export function ServingSummary({ serving }: { serving: DishServing }) {
  const { t, locale } = useFitCopy();
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const { item } = serving;
  const macros = [
    ["protein", t.plan.protein, item.macros?.protein_g],
    ["carbs", t.plan.carbs, item.macros?.carb_g],
    ["fat", t.plan.fat, item.macros?.fat_g],
  ] as const;

  return <div className="fit-serving-hero" aria-live="polite">
    <div className="fit-serving-hero-top">
      <div className="fit-serving-hero-label">
        <strong>{formatServingTitle(serving, t.nutrition.sizes[serving.size])} · {n.format(item.amount)} {t.plan.gram}</strong>
        <small>{t.nutrition.perServingNote}</small>
      </div>
      <div className="fit-serving-hero-kcal">
        <strong>{n.format(item.calories)}</strong>
        <small>{t.plan.calorieUnit}</small>
      </div>
    </div>
    <div className="fit-meal-macros fit-serving-hero-macros">
      {macros.map(([metric, label, value]) => value == null ? null : (
        <span key={metric} data-metric={metric}>
          <i aria-hidden="true" />{label} {n.format(value)}&nbsp;{t.plan.gram}
        </span>
      ))}
    </div>
  </div>;
}

// nnkienn: danh sách thẻ chọn cỡ khẩu phần (Nhỏ / Vừa / Lớn) dễ quét thay cho radio trần
export function ServingOptions({ portions, selected, onSelect, disabled, name }: {
  portions: DishServing[];
  selected?: DishServing;
  onSelect: (part: DishServing) => void;
  disabled?: boolean;
  name?: string;
}) {
  const { t, locale } = useFitCopy();
  const fallbackName = useId();
  const groupName = name ?? fallbackName;
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return <div className="fit-serving-list" role="radiogroup" aria-label={t.nutrition.size}>
    {portions.map(part => {
      const checked = selected === part || (selected?.unit === part.unit && selected?.size === part.size);
      const { item } = part;
      const macroParts = [
        item.macros?.protein_g != null ? `${t.plan.protein} ${n.format(item.macros.protein_g)} ${t.plan.gram}` : "",
        item.macros?.carb_g != null ? `${t.journal.carbsShort} ${n.format(item.macros.carb_g)} ${t.plan.gram}` : "",
        item.macros?.fat_g != null ? `${t.journal.fatShort} ${n.format(item.macros.fat_g)} ${t.plan.gram}` : "",
      ].filter(Boolean).join(" · ");

      return <label key={`${part.unit}-${part.size}`} className="fit-serving-card" data-selected={checked || undefined}>
        <input className="sr-only" type="radio" name={groupName} checked={checked} disabled={disabled}
          onChange={() => onSelect(part)} />
        <span className="fit-serving-radio" aria-hidden="true">
          {checked && <NavIcon name="check" />}
        </span>
        <span className="fit-serving-info">
          <span className="fit-serving-name">
            <strong>{formatServingTitle(part, t.nutrition.sizes[part.size])}</strong>
            <small>{n.format(item.amount)} {t.plan.gram}</small>
          </span>
          {macroParts && <small className="fit-serving-macros">{macroParts}</small>}
        </span>
        <span className="fit-serving-kcal">
          <strong>{n.format(item.calories)}</strong>
          <small>{t.plan.calorieUnit}</small>
        </span>
      </label>;
    })}
  </div>;
}

// nnkienn: bộ chọn số lượng khẩu phần có nút tăng/giảm và mức chọn nhanh
export function QuantityStepper({ label, value, onChange, onStepCommit, disabled, max = 100, showPresets = true }: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  onStepCommit?: (nextNumber: number) => void;
  disabled?: boolean;
  max?: number;
  showPresets?: boolean;
}) {
  const { t, locale } = useFitCopy();
  const inputId = useId();
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const parsed = Number(value.replace(",", "."));
  const current = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;

  function applyStep(delta: number) {
    const next = Math.min(max, Math.max(0.5, Math.round((current + delta) * 4) / 4));
    const formatted = String(next);
    onChange(formatted);
    onStepCommit?.(next);
  }

  return <div className="fit-qty-field">
    <div className="fit-qty-row">
      <label className="fit-qty-label" htmlFor={inputId}>{label}</label>
      <div className="fit-qty-stepper">
        <button type="button" className="fit-qty-btn" disabled={disabled || current <= 0.5}
          aria-label={t.nutrition.decreaseQuantity} onClick={() => applyStep(-0.5)}>−</button>
        <input id={inputId} type="number" inputMode="decimal" min=".01" max={max} step="any"
          value={value} disabled={disabled} onChange={event => onChange(event.currentTarget.value)} />
        <button type="button" className="fit-qty-btn" disabled={disabled || current >= max}
          aria-label={t.nutrition.increaseQuantity} onClick={() => applyStep(0.5)}>+</button>
      </div>
    </div>
    {showPresets && <div className="fit-qty-presets" role="group" aria-label={t.journal.quickPortion}>
      {quantityPresets.map(preset => {
        const active = Math.abs(parsed - preset) < 0.001;
        return <button key={preset} type="button" className="fit-chip-btn" aria-pressed={active} disabled={disabled}
          onClick={() => {
            onChange(String(preset));
            onStepCommit?.(preset);
          }}>
          {n.format(preset)}×
        </button>;
      })}
    </div>}
  </div>;
}
