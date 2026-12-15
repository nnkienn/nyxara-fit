import { useEffect, useState } from "react";
import { apiData, mealItemNutrition, quotedMealItem, type DraftItem, type MealItemDisplay, type PhotoReference, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { QuotaNotice, quotaExceeded } from "@/modules/settings/components/billing-plan";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: tra món ngoài kho, giữ mã ước tính và chuyển sang nhập tay khi máy chủ yêu cầu
export function DishEstimate({ name, photo, busy, onPick, onManual, onCatalog, onStart }: {
  name: string; photo?: PhotoReference; onStart?: () => void; busy: boolean; onPick: (item: DraftItem, display: MealItemDisplay) => void;
  onManual: (name: string) => void; onCatalog: (id: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const [online, setOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [quote, setQuote] = useState<components["schemas"]["NutritionQuote"]>();
  const [amount, setAmount] = useState("");
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // nnkienn: khóa ước tính khi trình duyệt mất kết nối
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const { item } = quote ?? {};
  const unit = item ? t.journal.units[item.food.unit] : t.plan.gram;
  const quantity = Number(amount);
  const valid = quantity > 0 && quantity <= 3000;
  const selection = quote && quotedMealItem(quote, quantity);
  const nutrition = item && mealItemNutrition(item, t, locale);

  // nnkienn: gửi lượng gram nếu đã nhập, lấy toàn bộ số xem trước từ backend
  async function estimate() {
    if (!navigator.onLine || loading || busy || (amount !== "" && !valid)) return;
    onStart?.();
    setLoading(true);
    setError("");
    setLimited(false);
    try {
      const request = { amount: valid ? quantity : undefined };
      const result = apiData(await browserApi.POST("/meals/estimate", { body: photo ? { ...photo, ...request } : { name, ...request } }));
      setQuote(result);
      if (result.status === "manual" && !photo) onManual(name);
      else if (result.dish_id) onCatalog(result.dish_id);
      else if (result.item) setAmount(String(result.item.amount));
    } catch (failure) {
      if (quotaExceeded(failure)) { setLimited(true); return; }
      setError(errorText(failure, t.error, t.nutrition.estimateOnline));
    } finally {
      setLoading(false);
    }
  }

  return <div className="flow" aria-busy={loading}>
    {!online && <p className="muted">{t.nutrition.estimateOnline}</p>}
    {limited && <QuotaNotice />}
    {error && <Notice status="alert">{error}</Notice>}
    {quote?.status === "manual" && <Notice>{quote.message ?? t.nutrition.manual}</Notice>}
    {item && nutrition && <>
      <strong>{item.food.name}</strong>
      <p>{nutrition.energy} · {nutrition.source}</p>
      <p className="muted">{t.nutrition.estimateBasis.replace("{amount}", new Intl.NumberFormat(locale).format(item.amount)).replace("{unit}", unit)}</p>
    </>}
    {quote?.status !== "manual" && <>
      {(!onStart || item) && <label>{t.journal.amount} ({unit})<input type="number" min=".01" max="3000" step="any"
        value={amount} disabled={busy || loading} onChange={event => setAmount(event.target.value)} /></label>}
      {item && (!photo || item.amount === quantity) ? <button className="button" type="button" disabled={!online || busy || loading || !selection}
        onClick={() => { if (selection) onPick(selection, { name: item.food.name, amount: quantity, unit }); }}>
        {onStart ? t.nutrition.addToMeal : t.journal.preview}
      </button> : <button className="secondary" type="button" disabled={!online || busy || loading || (amount !== "" && !valid)}
        onClick={estimate}>{loading ? t.loading : item ? t.nutrition.photo.adjust : t.nutrition.estimateDish}</button>}
    </>}
  </div>;
}
