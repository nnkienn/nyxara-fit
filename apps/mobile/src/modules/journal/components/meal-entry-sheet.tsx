import { QuotaNotice } from "@/modules/home/components/home-settings";
import { CameraView, type BarcodeScanningResult } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { apiData, formatPlanDate, mealArt, mealItemNutrition, mealTools, photoRange, servingText, type MealSuggestion, type components } from "@nyxara-fit/shared";
import { nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { type Meal, type useJournal } from "../hooks/use-journal";
import { RecipeBook } from "./recipes";
import { DishPicker, OtherDish } from "./dish-picker";
import { JournalCamera } from "./journal-camera";
import { ManualMeal } from "./manual-meal";
import { JournalSheet } from "./journal-sheet";

// nnkienn: xem trước món, ảnh hoặc bữa ăn lại trước khi lưu
export function MealEntrySheet({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    t, copy, locale, ui, styles, theme, number, dialog, busy, draft, pending, day, mealType, setMealType, mealSlotTypes,
    closeComposer, camera, setCamera, openCamera, recognizePhoto, mealText, setMealText, analyze,
    foods, selectedFoods, changeFood, preview, finishMeal, offline, dishSeed, previewDish, savePending, setPending, review,
  } = model;
  const [sharedReview, setSharedReview] = useState<string>();
  const [manualName, setManualName] = useState<string>();
  const [tool, setTool] = useState<keyof typeof copy.mealTools>();
  const local = pending?.data;
  const calories = draft?.calories ?? (local?.kind === "meal" ? local.calories : local?.meal.calories);
  const date = draft?.day ?? local?.body.day ?? (review?.data.kind === "review" ? review.data.result.day : undefined) ?? day;
  const previewType = draft ? draft.meal_type : local?.body.meal_type;
  const active = !offline && tool;
  const choosing = !!foods?.length;

  // nnkienn: quay lại ô nhập từ kho, nhãn hoặc danh sách nhận dạng
  function back() {
    if (active) {
      setTool(undefined);
      setManualName(undefined);
    } else model.setFoods(undefined);
  }

  const title = active === "barcode" ? copy.mealLabel : active ? copy.mealTools[active] : copy.logMeal;
  const picker = <DishPicker key={dishSeed?.id ?? "search"} seed={dishSeed} busy={busy} offline={offline}
    onPick={previewDish} onEstimate={preview} onManual={name => { setManualName(name); setTool("barcode"); }} />;
  return <JournalSheet title={draft || pending ? copy.preview : title} date={date && formatPlanDate(date, locale)}
    back={(active || choosing) && !review && !camera && !draft && !pending ? back : undefined}
    locked={busy || !!draft} close={closeComposer}>
    {dialog}
    <View style={draft || pending ? { display: "none" } : entry.body}>
      {!camera && <View accessibilityRole="radiogroup" accessibilityLabel={copy.mealType} style={entry.types}>
        {mealSlotTypes.map(type => <ButtonSurface key={type} accessibilityRole="radio" accessibilityLabel={copy.mealTypes[type]}
          accessibilityState={{ checked: mealType === type }} disabled={busy} onPress={() => setMealType(type)}
          style={[entry.type, { backgroundColor: theme.surface }, mealType === type && styles.controlSelected]}>
          {active !== "barcode" && <Svg width={40} height={36} viewBox="0 0 64 58" accessible={false}>
            {mealArt[type].map(([fill, d]) => <Path key={d} fill={fill} d={d} />)}
          </Svg>}
          <Text style={[entry.typeLabel, mealType === type && ui.activeSectionText]}>{copy.mealTypes[type]}</Text>
          {active !== "barcode" && mealType === type && <View style={[entry.check, { backgroundColor: theme.primary }]}>
            <Icon name="check" size={13} color={theme.primaryText} />
          </View>}
        </ButtonSurface>)}
      </View>}
      {model.photoQuota && <QuotaNotice />}
      {camera === "meal" && <JournalCamera onCapture={photo => recognizePhoto("meal", photo)}
        onClose={() => setCamera(undefined)} disabled={busy || model.syncing} />}
      {!dishSeed && !camera && !active && !choosing && <>
        {!offline && <>
          <Text style={styles.header}>{copy.mealInput}</Text>
          <TextInput accessibilityLabel={copy.mealInput} placeholder={copy.mealExample} multiline maxLength={800}
            value={mealText} onChangeText={setMealText} editable={!busy} style={[styles.input, ui.mealText]} />
        </>}
        <View style={ui.row}>
          <Button title={copy.takePhoto} accessibilityLabel={copy.mealPhoto} leadingIcon="camera" onPress={() => openCamera("meal")}
            disabled={busy} variant="secondary" style={[entry.action, { borderColor: theme.accentOutline }]} />
          {!offline && <Button title={copy.analyze} disabled={busy || !mealText.trim()} onPress={analyze} style={entry.action} />}
        </View>
        <Text style={[entry.hint, { color: theme.muted }]}>{copy.photoNote}</Text>
        {!offline && <View style={[entry.tools, { borderColor: theme.border }]}>
          {mealTools.map(icon => {
            const warm = icon === "bowl" || icon === "history";
            return <ButtonSurface key={icon} disabled={busy || (!model.profileId && icon !== "search")}
              onPress={() => setTool(icon)} style={entry.tool}>
              <View style={[entry.badge, { backgroundColor: warm ? theme.accent : theme.waterSurface }]}>
                <Icon name={icon} size={20} color={warm ? theme.accentText : theme.waterStrong} />
              </View>
              <Text style={entry.typeLabel}>{copy.mealTools[icon]}</Text>
            </ButtonSurface>;
          })}
        </View>}
      </>}
      {foods?.map(({ suggestion, id, amount, dish, portion, picked, skipped }, index) => {
        if (skipped) return null;
        const isRecipe = suggestion.item_kind === "recipe";
        const usesDish = suggestion.item_kind === "dish" || !!dish;
        const other = suggestion.item_kind === "unmatched"
          || (!suggestion.item_kind && !suggestion.recipe_id && !suggestion.dish_id && !suggestion.food_id);
        const portions = dish?.portions ?? suggestion.portions ?? [];
        const photo = suggestion.photo;
        const defaultSize = suggestion.default_size ?? "medium";
        const range = photoRange(suggestion, t, locale);
        return <View key={index} style={ui.record}>
          <Text style={styles.header}>{dish?.name_vi ?? suggestion.name}</Text>
          {photo?.question && <Text style={styles.body}>{t.nutrition.photo.questions[photo.question]}</Text>}
          {range && <Text accessibilityLiveRegion="polite" style={ui.calories}>{range}</Text>}
          {!!suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            {!photo && <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !dish }} disabled={busy}
              onPress={() => changeFood(index, { dish: undefined, portion: undefined,
                amount: other ? String(suggestion.initial_amount ?? suggestion.amount_g ?? "") : amount })}
              style={[ui.rowAction, !dish && styles.controlSelected]}><Text style={ui.sectionText}>{suggestion.name}</Text></ButtonSurface>}
            {suggestion.alternatives.map(option => <ButtonSurface key={option.id} accessibilityRole="radio"
              accessibilityState={{ checked: dish?.id === option.id }} disabled={busy}
              onPress={() => photo ? model.revisePhoto(index, {
                dish_id: option.id, size: defaultSize, quantity: suggestion.initial_amount ?? suggestion.quantity ?? 1, portion_factor: 1,
              }) : changeFood(index, { dish: option, portion: option.portions[option.default_portion_index ?? 0], picked: undefined,
                amount: other && !dish ? String(suggestion.quantity ?? 1) : amount })}
              style={[ui.rowAction, dish?.id === option.id && styles.controlSelected]}><Text style={ui.sectionText}>{option.name_vi}</Text></ButtonSurface>)}
          </View>}
          {photo && suggestion.dish_id ? <PhotoPortionControls key={suggestion.dish_id}
            item={suggestion} busy={busy} quantity={amount}
            onQuantityChange={next => changeFood(index, { amount: next })}
            onRevise={selection => model.revisePhoto(index, selection)} /> : usesDish ? <>
            <Text style={styles.muted}>{t.nutrition.estimate}</Text>
            {portions.map(part => <ButtonSurface key={part.unit + part.size} accessibilityRole="radio"
              accessibilityState={{ checked: portion === part }} disabled={busy} onPress={() => changeFood(index, { portion: part })}
              style={[ui.rowAction, portion === part && styles.controlSelected]}>
              <Text style={styles.body}>{servingText(part, t, locale)}</Text>
            </ButtonSurface>)}
            {!!portions.length && <Text style={styles.muted}>{t.nutrition.catalogSource}</Text>}
          </> : picked ? <>
            <Text style={styles.body}>{picked.display.name} · {picked.display.amount} {picked.display.unit}</Text>
            <Button title={copy.edit} variant="secondary" disabled={busy} onPress={() => changeFood(index, { picked: undefined })} />
          </> : <>
            {other && suggestion.candidates?.map(candidate => <ButtonSurface key={candidate.id} accessibilityRole="radio"
              accessibilityState={{ checked: id === candidate.id }} disabled={busy}
              onPress={() => changeFood(index, { id: candidate.id })} style={[ui.rowAction, id === candidate.id && styles.controlSelected]}>
              <Text style={ui.sectionText}>{candidate.label.name}</Text>
            </ButtonSurface>)}
            {!!suggestion.portion_text && <Text style={styles.muted}>{suggestion.portion_text}</Text>}
          </>}
          {!picked && ((usesDish && !photo) || (!usesDish && !!id) || isRecipe) && <>
            <Text style={styles.body}>{isRecipe ? t.recipes.quantity : copy.amount}{!usesDish && !isRecipe && ` (${t.plan.gram})`}</Text>
            <TextInput accessibilityLabel={(isRecipe ? t.recipes.quantity : copy.amount) + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
              value={amount} onChangeText={value => changeFood(index, { amount: value })} editable={!busy} style={styles.input} />
          </>}
          {other && !dish && <View style={picked ? { display: "none" } : undefined}>
            <OtherDish name={suggestion.name} busy={busy} offline={offline}
              photo={photo && model.photoReviewId ? { photo_item_id: photo.item_id, photo_review_id: model.photoReviewId } : undefined}
              onStart={() => changeFood(index, { id: "" })}
              onPick={(item, display) => changeFood(index, { picked: { item, display } })} />
          </View>}
          {other && <Button title={t.nutrition.skipDish} disabled={busy} variant="secondary"
            onPress={() => changeFood(index, { skipped: true })} />}
        </View>;
      })}
      {!active && selectedFoods?.length === 0 && <Text style={styles.muted}>{foods?.length ? t.nutrition.allSkipped : copy.noSuggestions}</Text>}
      {!!selectedFoods?.length && model.photoReviewId && <ButtonSurface accessibilityRole="checkbox"
        disabled={busy || offline} accessibilityState={{ checked: model.photoReviewId === sharedReview }}
        style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => setSharedReview(model.photoReviewId === sharedReview ? undefined : model.photoReviewId)}>
        <Text style={styles.body}>{model.photoReviewId === sharedReview ? "☑ " : "☐ "}{t.feedback.corrections}</Text>
      </ButtonSurface>}
      {!!selectedFoods?.length && <Button title={copy.preview} disabled={busy || offline || selectedFoods.includes(undefined)}
        onPress={() => preview(undefined, undefined, undefined, sharedReview)} variant="secondary" />}
      {!camera && (dishSeed || offline || active === "search") && picker}
      {active === "bowl" && model.profileId && <RecipeBook key={model.profileId} busy={busy} profile={model.profileId} preview={preview} />}
      {active === "barcode" && model.profileId && <BarcodeEntry key={model.profileId} model={model} profile={model.profileId} suggestedName={manualName} />}
      {active === "history" && model.profileId && <>
        <QuickMeals key={`favorites-${model.profileId}`} profile={model.profileId} model={model} favorites />
        <QuickMeals key={model.profileId} profile={model.profileId} model={model} />
      </>}
    </View>
    {(draft || local) && <>
      <View style={[ui.row, entry.total, { backgroundColor: theme.accent }]}>
        <Icon name="meal" color={theme.accentText} />
        <Text style={[entry.toolTitle, { color: theme.accentText }]}>{previewType ? copy.mealTypes[previewType] : copy.meals}</Text>
        {calories != null &&
          <Text style={[ui.mealKcal, ui.activeSectionText]}>{number.format(calories)} {t.plan.calorieUnit}</Text>}
      </View>
      {draft?.items.map((item, index) => {
        const nutrition = mealItemNutrition(item, t, locale);
        return <View key={index} style={ui.record}>
          <View style={ui.row}>
            <Text style={[ui.mealName, { flexShrink: 1 }]}>{item.food.name}</Text>
            <Text style={ui.calories}>{nutrition.energy}</Text>
          </View>
          <Text style={ui.label}>{number.format(item.amount)} {copy.units[item.food.unit]} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</Text>
          {!!nutrition.macros && <Text style={ui.label}>{nutrition.macros}</Text>}
        </View>;
      })}
      {local && <>
        <Text style={styles.body}>{local.kind === "meal" ? local.name : local.meal.items.map(item => item.food.name).join(", ")}</Text>
        <Notice text={t.nutrition.temporary} />
      </>}
      <View style={ui.row}>
        <Button title={copy.cancel} disabled={busy} variant="secondary" style={ui.weightCancel}
          onPress={() => draft ? finishMeal(draft, false) : setPending(undefined)} />
        <Button title={copy.confirmMeal} leadingIcon="check" disabled={busy} style={ui.weightSave}
          onPress={() => draft ? finishMeal(draft, true) : savePending()} />
      </View>
    </>}
    {!!model.error && <Notice text={model.error} alert />}
    {busy && <Notice text={copy.working} />}
  </JournalSheet>;
}

// nnkienn: các nút gửi cỡ và tùy chọn về máy chủ để tính lại (dùng chung cho Nhật ký và thẻ ảnh chat)
export function PhotoPortionControls({ item, busy, quantity, onQuantityChange, onRevise }: {
  item: MealSuggestion; busy: boolean; quantity: string;
  onQuantityChange: (amount: string) => void;
  onRevise: (selection: components["schemas"]["DishSelection"]) => void;
}) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const number = new Intl.NumberFormat(locale);
  const [grams, setGrams] = useState("");
  const { selection, factors, options } = item.photo ?? {};
  if (!item.dish_id) return null;
  const base = { dish_id: item.dish_id, size: item.default_size ?? ("medium" as const), options: selection?.options ?? [] };
  const count = Number(quantity.replace(",", "."));
  const measured = Number(grams.replace(",", "."));
  const valid = count > 0 && count <= (item.max_quantity ?? 100);
  const size = selection?.portion_factor;
  return <View style={styles.row}>
    <Text style={styles.body}>{t.journal.amount}</Text>
    <TextInput accessibilityLabel={t.journal.amount} keyboardType="decimal-pad" value={quantity}
      onChangeText={onQuantityChange} editable={!busy} style={styles.input} />
    {factors?.map(factor => <ButtonSurface key={factor} accessibilityRole="radio"
      accessibilityState={{ checked: size === factor }} disabled={busy || !valid}
      style={[styles.button, styles.secondary, size === factor && styles.controlSelected]}
      onPress={() => onRevise({ ...base, quantity: count, portion_factor: factor })}>
      <Text style={styles.body}>{t.nutrition.photo.factor.replace("{factor}", number.format(factor))}</Text>
    </ButtonSurface>)}
    {options?.map(option => {
      const active = base.options.includes(option.id);
      return <ButtonSurface key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: active }}
        style={[styles.button, styles.secondary, active && styles.controlSelected]} disabled={busy || !valid}
        onPress={() => onRevise({ ...base, ...(selection?.grams != null
          ? { quantity: 1, grams: selection.grams } : { quantity: count, portion_factor: size ?? 1 }),
          options: active ? base.options.filter(id => id !== option.id) : [...base.options, option.id] })}>
        <Text style={styles.body}>{option.name}</Text>
      </ButtonSurface>;
    })}
    <Text style={styles.body}>{t.nutrition.photo.measured} ({t.plan.gram})</Text>
    <TextInput accessibilityLabel={t.nutrition.photo.measured} keyboardType="decimal-pad" value={grams}
      onChangeText={setGrams} editable={!busy} style={styles.input} />
    <Button title={t.nutrition.photo.adjust} disabled={busy || !(measured > 0 && measured <= 3000)}
      onPress={() => onRevise({ ...base, quantity: 1, grams: measured })} />
  </View>;
}

// nnkienn: tải bữa đã xác nhận của đúng hồ sơ và chuyển cho luồng ăn lại hiện có
function QuickMeals({ profile, model, favorites }: { favorites?: boolean; profile: string; model: ReturnType<typeof useJournal> }) {
  const { t, styles, ui, today, number, repeat, busy } = model;
  const [meals, setMeals] = useState<Meal[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const nativeApi = nativeApiForProfile(profile);
    const request = favorites ? nativeApi.GET("/meals/favorites", { signal })
      : nativeApi.GET("/meals/recent", { params: { query: { limit: 5 } }, signal });
    void request.then(apiData).then(result => {
      if (!signal.aborted) setMeals(result);
    }).catch(failure => {
      if (!signal.aborted) setError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [favorites, profile, t]);

  if (error) return <Notice text={error} alert />;
  if (!meals) return favorites ? null : <Text style={styles.muted}>{t.loading}</Text>;
  if (!meals.length) return favorites ? null : <Text style={styles.muted}>{t.journal.noRecentMeals}</Text>;
  return <View style={ui.record}>
    <Text accessibilityRole="header" style={styles.header}>{favorites ? t.nutrition.favoriteMeals : t.nutrition.recentMeals}</Text>
    {meals.map(meal => <ButtonSurface key={meal.id} disabled={busy} onPress={() => repeat(meal, today)} style={ui.mealRow}>
      <Text style={[styles.body, { flex: 1 }]}>{meal.items.map(item => item.food.name).join(", ")}</Text>
      <Text style={ui.calories}>{number.format(meal.calories)} {t.plan.calorieUnit}</Text>
      <Text style={ui.sectionText}>{t.nutrition.repeat}</Text>
    </ButtonSurface>)}
  </View>;
}

// nnkienn: quét một lần, chọn lượng từ nhãn hoặc nhập tay khi mã chưa có dữ liệu
function BarcodeEntry({ model, profile, suggestedName }: {
  model: ReturnType<typeof useJournal>; profile: string; suggestedName?: string;
}) {
  const { t, styles, ui, camera, setCamera, openCamera, busy, preview } = model;
  const copy = t.nutrition;
  const scanned = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState<Pick<BarcodeScanningResult, "data" | "type">>();
  const [reading, setReading] = useState<components["schemas"]["LabelPhotoReading"]>();
  const [product, setProduct] = useState<components["schemas"]["FoodLabel"]>();
  const [quantity, setQuantity] = useState("");
  const amount = Number(quantity.replace(",", "."));

  // nnkienn: khóa callback đồng bộ để nhiều khung hình chỉ gửi một lượt tra
  async function lookup(scan: BarcodeScanningResult) {
    if (scanned.current || busy) return;
    scanned.current = true;
    setCamera(undefined);
    setLoading(true);
    try {
      const result = await nativeApiForProfile(profile).GET("/foods/barcodes/{barcode}", {
        params: { path: { barcode: scan.data }, query: { upc_e: scan.type === "upc_e" } },
      });
      setProduct(undefined);
      setMissing(undefined);
      if (result.response.status === 404) {
        setMissing({ data: scan.data, type: scan.type });
        return;
      }
      const label = apiData(result);
      if (!label.barcode) { setError(copy.barcodeError); return; }
      setQuantity(String(label.reference_amount));
      setProduct(label);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setLoading(false);
    }
  }

  return <View style={entry.body}>
    {camera === "label" ? <>
      <Text style={styles.muted}>{copy.aimLabel}</Text>
      <JournalCamera disabled={busy} onClose={() => setCamera(undefined)} onCapture={async file => {
        const label = await model.readLabel(file);
        if (label) { setProduct(undefined); setReading(label); }
      }} />
    </> : camera === "barcode" ? <>
      <Text style={styles.muted}>{copy.aimBarcode}</Text>
      <CameraView facing="back" style={{ height: 230, borderRadius: 12, overflow: "hidden" }}
        barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
        onBarcodeScanned={lookup} onMountError={() => { setCamera(undefined); setError(copy.barcodeError); }} />
      <Button title={t.journal.cancel} variant="secondary" onPress={() => { scanned.current = true; setCamera(undefined); }} />
    </> : !reading && <>
      {!missing && !product && <Text style={styles.muted}>{copy.barcodeHint}</Text>}
      <View style={ui.row}>
        <Button title={loading ? t.loading : copy.scanBarcode} leadingIcon="barcode" style={entry.action}
          disabled={busy || loading} variant="secondary" onPress={() => {
            scanned.current = false;
            setError("");
            void openCamera("barcode");
          }} />
        <Button title={copy.captureLabel} leadingIcon="camera" style={entry.action} disabled={busy || loading}
          onPress={() => { setError(""); void openCamera("label"); }} />
      </View>
    </>}
    {!!error && <Notice text={error} alert />}
    {!camera && product && <>
      <Text style={styles.header}>{product.name}</Text>
      <Text style={styles.body}>{product.kcal} {t.plan.calorieUnit} / {product.reference_amount} {t.journal.units[product.unit]}
        {product.unit === "serving" && product.serving_description && ` (${product.serving_description})`}</Text>
      <Text style={styles.body}>{copy.consumedAmount} ({t.journal.units[product.unit]})</Text>
      <TextInput accessibilityLabel={copy.consumedAmount} value={quantity} onChangeText={setQuantity}
        keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
      <Button title={t.journal.preview} disabled={busy || !(amount > 0 && amount <= 3000)} onPress={() => {
        if (product.barcode) preview([{ source: "barcode", barcode: product.barcode, unit: product.unit, amount }],
          [{ name: product.name, amount, unit: t.journal.units[product.unit] }]);
      }} />
    </>}
    <View style={camera ? { display: "none" } : entry.body}>
      {reading ? <Notice text={copy.checkLabel} /> : missing && <Notice text={copy.barcodeMissing} />}
      <ManualMeal key={reading ? "photo" : missing?.data} reading={reading} busy={busy || loading} onPreview={preview} suggestedName={missing ? undefined : suggestedName}
        barcode={missing?.data} upc_e={missing?.type === "upc_e"} onBack={() => setReading(undefined)} />
    </View>
  </View>;
}

// nnkienn: cho các ô chọn bữa và nút nhập xuống dòng trên màn hình hẹp
const entry = StyleSheet.create({
  body: { gap: 8 },
  types: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  type: { minHeight: 44, flexBasis: 64, flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 5,
    borderRadius: 16, borderWidth: 1.5, borderColor: "transparent", paddingVertical: 7 },
  typeLabel: { fontSize: 13, fontWeight: "600", textAlign: "center" },
  check: { position: "absolute", right: 3, top: 3, borderRadius: 9, padding: 2 },
  action: { flexGrow: 1, paddingHorizontal: 8 },
  hint: { fontSize: 13, lineHeight: 20 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 4, borderTopWidth: 1, paddingTop: 10 },
  tool: { flexBasis: 64, flexGrow: 1, alignItems: "center", gap: 5, borderRadius: 14 },
  badge: { padding: 7, borderRadius: 11 },
  toolTitle: { flex: 1, fontSize: 15, fontWeight: "600" },
  total: { padding: 14, borderRadius: 16 },
});
