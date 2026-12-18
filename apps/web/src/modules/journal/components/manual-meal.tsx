import { useEffect, useRef, useState } from "react";
import { useFitCopy } from "@/i18n/copy";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { QuotaNotice } from "@/modules/settings/components/billing-plan";
import { compressMealPhoto, mealPhotoCanvas } from "../meal-capture";
import { apiData, quotaExceeded, type components, type DraftItem, type MealItemDisplay } from "@nyxara-fit/shared";

type Reading = components["schemas"]["LabelPhotoReading"];
type CameraMode = "barcode" | "label";

// nnkienn: chỉ mở camera sau thao tác chụp, dừng cả khi đóng giữa lúc xin quyền
function PackageCamera({ mode, capture, cancel }: {
  mode: CameraMode; capture: (source: File | HTMLVideoElement) => void; cancel: () => void;
}) {
  const { t } = useFitCopy();
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    const preview = video.current;
    if (!preview) return;
    let closed = false;
    let stream: MediaStream | undefined;
    // nnkienn: ưu tiên camera sau, không xin quyền âm thanh
    async function start(element: HTMLVideoElement) {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (closed) { camera.getTracks().forEach(track => track.stop()); return; }
      stream = camera;
      element.srcObject = camera;
      await element.play();
      if (!closed) setReady(true);
    }
    void start(preview).catch(() => {
      stream?.getTracks().forEach(track => track.stop());
      if (!closed) setDenied(true);
    });
    return () => {
      closed = true;
      stream?.getTracks().forEach(track => track.stop());
      preview.srcObject = null;
    };
  }, []);
  return <div className="flow fit-package-camera">
    <p>{mode === "barcode" ? t.nutrition.aimBarcode : t.nutrition.aimLabel}</p>
    <video hidden={denied} ref={video} className="fit-qr-preview" autoPlay muted playsInline aria-hidden="true" />
    {denied ? <Notice status="alert">{t.journal.photoDenied}</Notice> :
      <button className="button" type="button" disabled={!ready} onClick={() => { if (video.current) capture(video.current); }}>
        <NavIcon name="camera" />{t.journal.takePhoto}
      </button>}
    <div className="actions">
      <input id="package-photo" className="fit-meal-photo-input" type="file" accept="image/*" onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (file) capture(file);
      }} />
      <label htmlFor="package-photo" className="secondary">{t.nutrition.choosePhoto}</label>
      <button className="secondary" type="button" onClick={cancel}>{t.journal.cancel}</button>
    </div>
  </div>;
}

// nnkienn: nhập số trên nhãn theo khẩu phần và gửi backend tính bản xem trước
export function ManualMeal({ busy, onPreview, suggestedName, inMeal, barcode, upc_e, reading, onBack }: {
  barcode?: string; upc_e?: boolean; reading?: Reading; onBack?: () => void;
  busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void; suggestedName?: string; inMeal?: boolean;
}) {
  const { t } = useFitCopy();
  const copy = t.nutrition;
  const [unit, setUnit] = useState<Extract<DraftItem, { source: "manual" }>["unit"]>(reading?.unit ?? "serving");
  const [open, setOpen] = useState(Boolean(suggestedName || barcode || reading));
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!suggestedName && !barcode && !reading) return;
    setOpen(true);
  }, [suggestedName, barcode, reading]);
  useEffect(() => {
    if (!open || !nameInput.current) return;
    if (reading?.name || suggestedName) nameInput.current.value = reading?.name ?? suggestedName ?? "";
    if (suggestedName && !reading) nameInput.current.focus();
  }, [open, suggestedName, reading]);
  return <div className="fit-meal-suggestion fit-manual-panel" data-open={open || undefined}>
    {!reading && <button type="button" className="fit-manual-toggle" aria-expanded={open}
      disabled={busy} onClick={() => setOpen(current => !current)}>
      <span>{t.nutrition.manual}</span>
      <NavIcon name={open ? "close" : "plus"} />
    </button>}
    {open && <form className="flow" onSubmit={event => {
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
      {barcode && <small className="muted">{copy.barcode} · {barcode}</small>}
      <label>{t.nutrition.query}<input ref={nameInput} name="name" required maxLength={160} disabled={busy} /></label>
      <fieldset disabled={busy}>
        <legend>{copy.labelBasis}</legend>
        {(["serving", "g", "ml"] as const).map(value => <label key={value} className="check">
          <input type="radio" name="unit" value={value} checked={unit === value} onChange={() => setUnit(value)} />{copy.labelUnits[value]}
        </label>)}
      </fieldset>
      <div className="fit-label-values">
        <label>{copy.referenceCalories}<input name="reference_kcal" defaultValue={reading?.reference_kcal} type="number" required min="0"
          max="10000" step="any" disabled={busy} /></label>
        <label>{copy.consumedAmount} ({t.journal.units[unit]})<input key={unit} name="amount" type="number" required min=".01"
          max="3000" step="any" disabled={busy} /></label>
      </div>
      <small className="muted">{copy.optionalMacros}</small>
      <div className="fit-label-values">
        {([["protein_g", t.plan.protein], ["fat_g", t.plan.fat], ["carb_g", t.plan.carbs]] as const).map(([key, label]) =>
          <label key={key}>{label} ({t.plan.gram})<input type="number" name={key} defaultValue={reading?.[key] ?? ""} min="0" max={unit === "g" ? 100 : 3000}
            step="any" disabled={busy} /></label>)}
      </div>
      <div className="fit-label-actions">
        {(reading || onBack) && <button type="button" className="secondary" disabled={busy} onClick={onBack}>{t.back}</button>}
        <button className={reading ? "button" : "secondary"} disabled={busy}>{inMeal ? t.nutrition.addToMeal : t.journal.preview}</button>
      </div>
    </form>}
  </div>;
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
  const [camera, setCamera] = useState<CameraMode>();
  const [reading, setReading] = useState<Reading>();
  const [limited, setLimited] = useState(false);

  // nnkienn: xóa kết quả cũ mỗi lần đổi mã hoặc loại mã
  function resetLookup() {
    setMissing(false);
    setReading(undefined);
    setProduct(undefined);
    setError("");
  }

  // nnkienn: mã đọc trong trình duyệt đi cùng luồng tra sản phẩm với mã gõ tay
  async function lookup(source?: File | HTMLVideoElement) {
    let code = barcode;
    let upc = upc_e;
    if (source) {
      const context = await mealPhotoCanvas(source);
      const photo = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
      const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
      const wasm = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url);
      prepareZXingModule({ overrides: { locateFile: () => wasm.href } });
      const [scan] = await readBarcodes(photo, {
        formats: ["EAN13", "EAN8", "UPCA", "UPCE", "ITF14"], maxNumberOfSymbols: 1,
      });
      if (!scan?.isValid || !/^\d{8,14}$/.test(scan.text)) { setError(copy.barcodeError); return; }
      code = scan.text;
      upc = scan.format === "UPCE";
      setBarcode(code);
      setUpcE(upc);
    }
    resetLookup();
    const result = await browserApi.GET("/foods/barcodes/{barcode}", {
      params: { path: { barcode: code }, query: { upc_e: upc } },
    });
    if (result.response.status === 404) { setMissing(true); return; }
    const label = apiData(result);
    if (!label.barcode) throw new Error();
    setProduct(label);
  }

  // nnkienn: chỉ gửi ảnh nhãn cho máy chủ, giữ mã chưa có sản phẩm để lập nháp
  async function readPackage(source?: File | HTMLVideoElement) {
    if (loading || busy) return;
    setLoading(true);
    setError("");
    setLimited(false);
    try {
      if (camera !== "label" || !source) return await lookup(source);
      const photo = await compressMealPhoto(source);
      const result = await browserApi.POST("/foods/labels/photo", {
        headers: { "Content-Type": photo.type }, body: "", bodySerializer: () => photo,
      });
      const label = apiData(result);
      setProduct(undefined);
      setReading(label);
    } catch (failure) {
      if (quotaExceeded(failure)) setLimited(true);
      else setError(errorText(failure, camera === "label" ? t.journal.photoInvalid : copy.barcodeError, t.offline));
    } finally {
      setCamera(undefined);
      setLoading(false);
    }
  }

  return <>
    {camera && !loading && <PackageCamera mode={camera} capture={readPackage} cancel={() => setCamera(undefined)} />}
    {loading && <p role="status">{t.journal.working}</p>}
    {limited && <QuotaNotice />}
    {error && <Notice status="alert">{error}</Notice>}
    <div className="fit-package-fields" hidden={!!camera || loading}>
      {!reading && <>
        {!missing && !product && <p className="muted">{copy.barcodeHint}</p>}
        <div className="actions">
          <button className="secondary" type="button" disabled={busy} onClick={() => setCamera("barcode")}>
            <NavIcon name="barcode" />{copy.captureBarcode}
          </button>
          <button className="button" type="button" disabled={busy} onClick={() => setCamera("label")}>
            <NavIcon name="camera" />{copy.captureLabel}
          </button>
        </div>
      </>}
      {!reading && <form className="flow fit-package-lookup" onSubmit={event => { event.preventDefault(); void readPackage(); }}>
        <label>{copy.barcode}<input inputMode="numeric" required minLength={8} maxLength={14} pattern="[0-9]+"
          value={barcode} disabled={busy} onChange={event => { resetLookup(); setBarcode(event.target.value); setUpcE(false); }} /></label>
        {barcode.length === 8 && <label className="check"><input type="checkbox" checked={upc_e} disabled={busy}
          onChange={event => { resetLookup(); setUpcE(event.target.checked); }} />{copy.upcE}</label>}
        <button className="secondary" disabled={busy}>{copy.lookupBarcode}</button>
      </form>}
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
      {reading ? <Notice>{copy.checkLabel}</Notice> : missing && <Notice>{copy.barcodeMissing}</Notice>}
      <ManualMeal key={reading ? "photo" : missing ? barcode : undefined} reading={reading} busy={busy || loading} onPreview={onPreview} suggestedName={missing ? undefined : suggestedName}
        barcode={missing ? barcode : undefined} upc_e={missing && upc_e} onBack={() => setReading(undefined)} />
    </div>
  </>;
}
