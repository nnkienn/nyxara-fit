import { useEffect, useRef, useState } from "react";
import { useFitCopy } from "@/i18n/copy";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { apiData, type components, type DraftItem, type MealItemDisplay } from "@nyxara-fit/shared";

// nnkienn: nhập số trên nhãn theo khẩu phần và gửi backend tính bản xem trước
export function ManualMeal({ busy, onPreview, suggestedName, inMeal, barcode, upc_e }: {
  barcode?: string; upc_e?: boolean;
  busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void; suggestedName?: string; inMeal?: boolean;
}) {
  const { t } = useFitCopy();
  const copy = t.nutrition;
  const [unit, setUnit] = useState<Extract<DraftItem, { source: "manual" }>["unit"]>("serving");
  const details = useRef<HTMLDetailsElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if ((!suggestedName && !barcode) || !details.current || !nameInput.current) return;
    details.current.open = true;
    nameInput.current.value = suggestedName ?? "";
    nameInput.current.focus();
  }, [suggestedName, barcode]);
  return <details className="fit-meal-suggestion" ref={details}>
    <summary>{t.nutrition.manual}</summary>
    <form className="flow" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get("name")).trim();
      const amount = Number(fields.get("amount"));
      // nnkienn: giữ số 0 trên nhãn và gửi null cho ô trống
      const grams = (key: string) => fields.get(key) ? Number(fields.get(key)) : null;
      if (name) onPreview([{
        source: "manual", unit, name, amount, barcode, upc_e, reference_kcal: Number(fields.get("reference_kcal")),
        reference_macros: { protein_g: grams("protein_g"), fat_g: grams("fat_g"), carb_g: grams("carb_g") },
      }], [{ name, amount, unit: t.journal.units[unit] }]);
    }}>
      {barcode && <label>{copy.barcode}<input value={barcode} readOnly /></label>}
      <label>{t.nutrition.query}<input ref={nameInput} name="name" required maxLength={160} disabled={busy} /></label>
      <fieldset disabled={busy}>
        <legend>{copy.labelBasis}</legend>
        {(["serving", "g", "ml"] as const).map(value => <label key={value} className="check">
          <input type="radio" name="unit" checked={unit === value} onChange={() => setUnit(value)} />{copy.labelUnits[value]}
        </label>)}
      </fieldset>
      <label>{copy.referenceCalories}<input name="reference_kcal" type="number" required min="0"
        max="10000" step="any" disabled={busy} /></label>
      <p className="muted">{copy.optionalMacros}</p>
      {([["protein_g", t.plan.protein], ["fat_g", t.plan.fat], ["carb_g", t.plan.carbs]] as const).map(([key, label]) =>
        <label key={key}>{label} ({t.plan.gram})<input type="number" name={key} min="0" max={unit === "g" ? 100 : 3000}
          step="any" disabled={busy} /></label>)}
      <label>{copy.consumedAmount} ({t.journal.units[unit]})<input key={unit} name="amount" type="number" required min=".01"
        max="3000" step="any" disabled={busy} /></label>
      <button className="secondary" disabled={busy}>{inMeal ? t.nutrition.addToMeal : t.journal.preview}</button>
    </form>
  </details>;
}

// nnkienn: tra bao bì bằng mã nhập tay, dùng lại form nhãn nếu chưa có sản phẩm
export function LabelEntry({ busy, onPreview, suggestedName }: Parameters<typeof ManualMeal>[0]) {
  const { t } = useFitCopy();
  const copy = t.nutrition;
  const [barcode, setBarcode] = useState("");
  const [upc_e, setUpcE] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [product, setProduct] = useState<components["schemas"]["FoodLabel"]>();

  const productCode = product?.barcode;

  // nnkienn: xóa kết quả cũ mỗi lần đổi mã hoặc loại mã
  function resetLookup() {
    setMissing(false);
    setProduct(undefined);
    setError("");
  }

  // nnkienn: chỉ chuyển sang nhập nhãn khi API báo không có sản phẩm
  async function lookup() {
    resetLookup();
    setLoading(true);
    try {
      const result = await browserApi.GET("/foods/barcodes/{barcode}", { params: { path: { barcode }, query: { upc_e } } });
      if (result.response.status === 404) setMissing(true);
      else {
        const label = apiData(result);
        if (!label.barcode) throw new Error();
        setProduct(label);
      }
    } catch (failure) {
      setError(errorText(failure, copy.barcodeError, t.offline));
    } finally {
      setLoading(false);
    }
  }

  return <>
    <form className="flow" onSubmit={event => { event.preventDefault(); void lookup(); }}>
      <label>{copy.barcode}<input inputMode="numeric" required minLength={8} maxLength={14} pattern="[0-9]+"
        value={barcode} disabled={busy || loading} onChange={event => { resetLookup(); setBarcode(event.target.value); setUpcE(false); }} /></label>
      {barcode.length === 8 && <label className="check"><input type="checkbox" checked={upc_e} disabled={busy || loading}
        onChange={event => { resetLookup(); setUpcE(event.target.checked); }} />{copy.upcE}</label>}
      <button className="secondary" disabled={busy || loading}>{loading ? t.loading : copy.lookupBarcode}</button>
    </form>
    {error && <Notice status="alert">{error}</Notice>}
    {product && productCode && <form className="flow" onSubmit={event => {
      event.preventDefault();
      const amount = Number(new FormData(event.currentTarget).get("amount"));
      onPreview([{ source: "barcode", barcode: productCode, unit: product.unit, amount }],
        [{ name: product.name, amount, unit: t.journal.units[product.unit] }]);
    }}>
      <strong>{product.name}</strong>
      <p>{product.kcal} {t.plan.calorieUnit} / {product.reference_amount} {t.journal.units[product.unit]}
        {product.unit === "serving" && product.serving_description && ` (${product.serving_description})`}</p>
      <label>{copy.consumedAmount} ({t.journal.units[product.unit]})<input name="amount" type="number" required
        defaultValue={product.reference_amount} min=".01" max="3000" step="any" disabled={busy} /></label>
      <button className="button" disabled={busy}>{t.journal.preview}</button>
    </form>}
    {missing && <Notice>{copy.barcodeMissing}</Notice>}
    <ManualMeal key={missing ? barcode : undefined} busy={busy || loading} onPreview={onPreview} suggestedName={missing ? undefined : suggestedName}
      barcode={missing ? barcode : undefined} upc_e={missing && upc_e} />
  </>;
}
