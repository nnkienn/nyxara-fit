import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiData, dishItem, servingText, type components, type Dish, type DishItem, type DishServing, type DraftItem, type MealItemDisplay, type PhotoReference } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, ButtonSurface, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import type { DishSeed } from "../hooks/use-journal";
import { RecipePicker } from "./recipes";
import { DishEstimate } from "./dish-estimate";
import { ManualMeal } from "./manual-meal";
import { readCatalog, searchOfflineDishes } from "../services/offline-store";

// nnkienn: chọn khẩu phần của kho cho bản nháp, chỉ ước tính khi có số đã lưu của khẩu phần đó
export function DishPicker({ seed, offline, busy, onPick, onEstimate, onManual }: {
  seed?: DishSeed; offline: boolean; busy: boolean;
  onPick: (item: DishItem, name: string, servingCalories?: number) => void;
  onEstimate: (items: DraftItem[], names: MealItemDisplay[]) => void;
  onManual: (name: string) => void;
}) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const copy = t.nutrition;
  const [q, setQuery] = useState("");
  const [search, setSearch] = useState<{ q: string }>();
  const [matches, setMatches] = useState<(Dish | components["schemas"]["PersonalRecipe"])[]>();
  const [selected, setSelected] = useState(seed?.id);
  const [dish, setDish] = useState<Dish>();
  const [options, setOptions] = useState<string[]>([]);
  const [portion, setPortion] = useState(seed?.serving);
  const [quantity, setQuantity] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cached, setCached] = useState(offline);

  useEffect(() => {
    if (!search || selected) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    // nnkienn: dùng cả từ khoá trong tên và biệt danh trên bản kho cục bộ
    async function query() {
      if (!offline) {
        try { return apiData(await nativeApi.GET("/dishes", { params: { query: search! }, signal })); }
        catch (failure) { if (signal.aborted || !(failure instanceof TypeError)) throw failure; }
      }
      const catalog = await readCatalog();
      if (!catalog) throw new Error(copy.catalogUnavailable);
      return searchOfflineDishes(catalog.dishes, search!.q);
    }
    void query().then(items => { if (!signal.aborted) setMatches(items); }).catch(failure => {
      if (!signal.aborted) setError(failure instanceof Error && failure.message === copy.catalogUnavailable ? failure.message : nativeError(failure, t));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [copy.catalogUnavailable, offline, search, selected, t]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    const requestedOptions = offline ? [] : options;
    // nnkienn: lưu đúng khẩu phần đã tải và tra máy chủ khi có tuỳ chọn chế biến
    async function detail() {
      if (!offline) {
        try {
          const result = apiData(await nativeApi.GET("/dishes/{dish_id}", {
            params: { path: { dish_id: selected! }, query: { option: requestedOptions.length ? requestedOptions : undefined } },
            querySerializer: { array: { style: "form", explode: true } }, signal,
          }));
          return { result, fromCache: false };
        } catch (failure) {
          if (signal.aborted || !(failure instanceof TypeError)) throw failure;
        }
      }
      return { result: (await readCatalog())?.dishes.find(item => item.id === selected), fromCache: true };
    }
    void detail().then(({ result, fromCache }) => {
      if (signal.aborted) return;
      setCached(fromCache);
      setDish(result);
      if (!result) setError(copy.catalogUnavailable);
      setPortion(current =>
        result?.portions.find(part => part.unit === current?.unit && part.size === current.size)
        ?? result?.portions[result.default_portion_index ?? 0],
      );
    }).catch(failure => {
      if (!signal.aborted) setError(nativeError(failure, t));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [copy.catalogUnavailable, offline, options, selected, t]);

  const amount = Number(quantity.replace(",", "."));
  return <View style={styles.row}>
    {!seed && <>
      <TextInput accessibilityLabel={copy.query} placeholder={copy.search} value={q} onChangeText={setQuery}
        maxLength={120} editable={!busy} style={styles.input} />
      <Button title={copy.search} variant="secondary" disabled={!q.trim() || busy || loading} onPress={() => {
        setSelected(undefined); setDish(undefined); setMatches(undefined); setSearch({ q: q.trim() });
      }} />
    </>}
    {loading && <Notice text={t.loading} />}
    {error && <Notice text={error} alert />}
    {!loading && !selected && matches?.length === 0 && search && <>
      <Text style={styles.muted}>{copy.noDishes}</Text>
      <DishEstimate key={search.q} name={search.q} busy={busy} offline={offline} onPick={onEstimate} onManual={onManual} onCatalog={setSelected} />
    </>}
    {!selected && matches?.map(item => "serving" in item
      ? <RecipePicker key={item.id} recipe={item} busy={busy || loading || offline} preview={onEstimate} />
      : <Button key={item.id} title={item.name_vi} variant="secondary"
      disabled={busy || loading} onPress={() => { setPortion(undefined); setOptions([]); setSelected(item.id); }} />)}
    {dish && <>
      <Text accessibilityRole="header" style={styles.header}>{dish.name_vi}</Text>
      {!offline && !cached && dish.options.length > 0 && <>
        <Text style={styles.body}>{copy.options}</Text>
        {dish.options.map(option => <ButtonSurface key={option.id} accessibilityRole="checkbox"
          accessibilityState={{ checked: options.includes(option.id), disabled: busy || loading }}
          disabled={busy || loading} style={[styles.button, styles.secondary, options.includes(option.id) && styles.controlSelected]}
          onPress={() => setOptions(current => current.includes(option.id) ? current.filter(id => id !== option.id) : [...current, option.id])}>
          <Text style={styles.body}>{option.name_vi}</Text>
        </ButtonSurface>)}
      </>}
      <Text style={styles.body}>{copy.size}</Text>
      <Text style={styles.muted}>{copy.estimate}</Text>
      {dish.portions.map(part => <ButtonSurface key={part.unit + part.size} accessibilityRole="radio"
        accessibilityState={{ checked: portion === part }} disabled={busy || loading} onPress={() => setPortion(part)}
        style={[styles.button, styles.secondary, portion === part && styles.controlSelected]}>
        <Text style={styles.body}>{servingText(part, t, locale)}</Text>
      </ButtonSurface>)}
      <Text style={styles.body}>{t.journal.amount}</Text>
      <TextInput accessibilityLabel={t.journal.amount} style={styles.input} keyboardType="decimal-pad" maxLength={8}
        value={quantity} onChangeText={setQuantity} editable={!busy} />
      {dish.steps.length > 0 && <Text style={styles.header}>{copy.steps}</Text>}
      {dish.steps.map((step, index) => <Text style={styles.body} key={index}>{step}</Text>)}
      <Text style={styles.muted}>{copy.source} · {dish.source}</Text>
      <Button title={copy.logDish} disabled={busy || loading || !!error || !portion || !(amount > 0 && amount <= 100)}
        onPress={() => {
          if (!portion) return;
          const appliedOptions = cached || offline ? [] : options;
          onPick(dishItem(dish.id, portion, amount, appliedOptions), dish.name_vi,
            appliedOptions.length === 0 ? portion.item.calories : undefined);
        }} />
    </>}
  </View>;
}

// nnkienn: giữ kết quả ước tính, nhập nhãn hoặc chọn lại từ kho trong đúng dòng của bữa
export function OtherDish({ name, photo, busy, offline, onStart, onPick }: {
  name: string; photo?: PhotoReference; busy: boolean; onStart: () => void; offline: boolean; onPick: (item: DraftItem, display: MealItemDisplay) => void;
}) {
  const { t } = useLanguage();
  const [manual, setManual] = useState<string>();
  const [catalog, setCatalog] = useState<string>();
  const [search, setSearch] = useState(false);
  // nnkienn: chỉ thêm món đang xử lý vào bữa
  const pick = ([item]: DraftItem[], [display]: MealItemDisplay[]) => onPick(item, display);
  return <>
    {photo && !search && <Button title={t.nutrition.search} variant="secondary" disabled={busy}
      onPress={() => { onStart(); setSearch(true); }} />}
    {catalog || search ? <DishPicker seed={catalog ? { id: catalog } : undefined} busy={busy} offline={offline}
      onPick={(item, name) => onPick(item, { name, amount: item.quantity, unit: item.unit ?? undefined })}
      onEstimate={pick} onManual={setManual} />
      : <DishEstimate onStart={onStart} name={name} photo={photo} busy={busy} offline={offline} onPick={pick}
        onManual={setManual} onCatalog={setCatalog} />}
    {photo && !manual && <Button title={t.nutrition.manual} variant="secondary" disabled={busy} onPress={() => setManual(name)} />}
    {manual && <ManualMeal inMeal busy={busy} suggestedName={manual} onPreview={pick} />}
  </>;
}
