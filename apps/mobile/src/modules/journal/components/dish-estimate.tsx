import { QuotaNotice } from "@/modules/home/components/home-settings";
import { quotaExceeded } from "@/modules/journal/services/quota";
import { useState } from "react";
import { View } from "react-native";
import { apiData, mealItemNutrition, quotedMealItem, type DraftItem, type MealItemDisplay, type PhotoReference, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";

// nnkienn: đọc số ước tính từ backend, cho điều chỉnh lượng hoặc chuyển sang nhập tay
export function DishEstimate({ name, photo, offline, busy, onPick, onManual, onCatalog, onStart }: {
  name: string; photo?: PhotoReference; onStart?: () => void; offline: boolean; busy: boolean;
  onPick: (items: DraftItem[], names: MealItemDisplay[]) => void; onManual: (name: string) => void; onCatalog: (id: string) => void;
}) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [quote, setQuote] = useState<components["schemas"]["NutritionQuote"]>();
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState("");
  const item = quote?.item;
  const unit = item ? t.journal.units[item.food.unit] : t.plan.gram;
  const value = Number(amount.replace(",", "."));
  const valid = value > 0 && value <= 3000;
  const selection = quote && quotedMealItem(quote, value);
  const nutrition = item && mealItemNutrition(item, t, locale);

  // nnkienn: giữ lượng người dùng nhập và chỉ gửi lúc có mạng
  async function estimate() {
    if (busy || loading || offline || (amount !== "" && !valid)) return;
    onStart?.();
    setLoading(true);
    setError("");
    setLimited(false);
    try {
      const request = { amount: valid ? value : undefined };
      const result = apiData(await nativeApi.POST("/meals/estimate", { body: photo ? { ...photo, ...request } : { name, ...request } }));
      setQuote(result);
      if (result.status === "manual") onManual(name);
      else if (result.dish_id) onCatalog(result.dish_id);
      else if (result.item) setAmount(String(result.item.amount));
    } catch (failure) {
      if (quotaExceeded(failure)) { setLimited(true); return; }
      setError(failure instanceof TypeError ? t.nutrition.estimateOnline : nativeError(failure, t));
    } finally {
      setLoading(false);
    }
  }

  if (offline) return <Notice text={t.nutrition.estimateOnline} />;
  return <View style={styles.row}>
    {limited && <QuotaNotice />}
    {error ? <Notice text={error} alert /> : null}
    {quote?.status === "manual" && <Notice text={quote.message ?? t.nutrition.manual} />}
    {item && nutrition && <>
      <Text style={styles.header}>{item.food.name}</Text>
      <Text style={styles.body}>{nutrition.energy} · {nutrition.source}</Text>
      <Text style={styles.muted}>{t.nutrition.estimateBasis.replace("{amount}", new Intl.NumberFormat(locale).format(item.amount)).replace("{unit}", unit)}</Text>
    </>}
    {quote?.status !== "manual" && <>
      {(!onStart || item) && <><Text style={styles.body}>{t.journal.amount} ({unit})</Text>
      <TextInput accessibilityLabel={`${t.journal.amount} (${unit})`} keyboardType="decimal-pad" maxLength={8}
        value={amount} onChangeText={setAmount} editable={!busy && !loading} style={styles.input} /></>}
      {item && (!photo || item.amount === value) ? <Button title={onStart ? t.nutrition.addToMeal : t.journal.preview} disabled={busy || loading || !selection}
        onPress={() => { if (selection) onPick([selection], [{ name: item.food.name, amount: value, unit }]); }} />
        : <Button title={item ? t.nutrition.photo.adjust : t.nutrition.estimateDish} busy={loading} disabled={busy || (amount !== "" && !valid)} onPress={estimate} />}
    </>}
  </View>;
}
