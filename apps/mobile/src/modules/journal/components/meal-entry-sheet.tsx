import { QuotaNotice } from "@/modules/home/components/home-settings";
import { CameraView, type BarcodeScanningResult } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { apiData, mealItemNutrition, photoRange, servingText, type MealSuggestion, type components } from "@nyxara-fit/shared";
import { nativeApiForProfile, nativeError } from "@/client/api";
import { Button, ButtonSurface, Notice } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { mealTypes, type Meal, type useJournal } from "../hooks/use-journal";
import { RecipeBook } from "./recipes";
import { DishPicker, OtherDish } from "./dish-picker";
import { JournalCamera } from "./journal-camera";
import { ManualMeal } from "./manual-meal";
import { JournalSheet } from "./journal-sheet";

// nnkienn: xem trước món, ảnh hoặc bữa ăn lại trước khi lưu
export function MealEntrySheet({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    t, copy, locale, ui, styles, theme, number, dialog, busy, draft, pending, day, mealType, setMealType,
    closeComposer, camera, setCamera, openCamera, recognizePhoto, mealText, setMealText, analyze,
    foods, selectedFoods, changeFood, preview, finishMeal, offline, dishSeed, previewDish, savePending, setPending, review,
  } = model;
  const [sharedReview, setSharedReview] = useState<string>();
  const [manualName, setManualName] = useState<string>();
  const local = pending?.data;
  const localCalories = local?.kind === "meal" ? local.calories : local?.meal.calories;
  const confirmedDay = review?.data.kind === "review" ? review.data.result.day : day;
  return <JournalSheet title={mealType ? copy.logMealType.replace("{meal}", copy.mealTypes[mealType].toLowerCase()) : copy.logMeal}
    locked={busy || !!draft} close={closeComposer}>
    {dialog}
    <View style={draft || pending ? { display: "none" } : ui.form}>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.mealType} style={ui.row}>
        {mealTypes.map(type => <ButtonSurface key={type} accessibilityRole="radio" accessibilityState={{ checked: mealType === type }}
          disabled={busy} onPress={() => setMealType(type)} style={[ui.rowAction, mealType === type && styles.controlSelected]}>
          <Text style={ui.sectionText}>{copy.mealTypes[type]}</Text>
        </ButtonSurface>)}
      </View>
      {model.photoQuota && <QuotaNotice />}
      {!dishSeed && camera !== "barcode" && (camera === "meal" ? <JournalCamera onCapture={photo => recognizePhoto("meal", photo)}
        onClose={() => setCamera(undefined)} disabled={busy || model.syncing} />
        : <><Text style={styles.muted}>{copy.mealPhotoHint}</Text>
          <Button title={copy.mealPhoto} onPress={() => openCamera("meal")} disabled={busy} variant="secondary" /></>)}
      {!offline && !dishSeed && !camera && <>
        <Text style={styles.body}>{copy.mealInput}</Text>
        <TextInput accessibilityLabel={copy.mealInput} placeholder={copy.mealExample} placeholderTextColor={theme.muted} multiline maxLength={800}
          value={mealText} onChangeText={setMealText} editable={!busy} style={[styles.input, ui.mealText]} />
        <Button title={copy.analyze} disabled={busy || !mealText.trim()} onPress={analyze} />
      </>}
      {!offline && !camera && !dishSeed && !review && !foods?.length && model.profileId &&
        <RecipeBook key={model.profileId} busy={busy} profile={model.profileId} preview={preview} />}
      {!offline && !camera && !dishSeed && !busy && !draft && !pending && !review && !foods?.length && model.profileId &&
        <View key={model.profileId} style={ui.form}>
          <QuickMeals profile={model.profileId} model={model} favorites />
          <QuickMeals profile={model.profileId} model={model} />
        </View>}
      {!camera && <DishPicker key={dishSeed?.id ?? "search"} seed={dishSeed} busy={busy} offline={offline} onPick={previewDish} onEstimate={preview} onManual={setManualName} />}
      {!offline && !dishSeed && camera !== "meal" && model.profileId &&
        <BarcodeEntry key={`barcode-${model.profileId}-${manualName ?? ""}`} model={model} profile={model.profileId} suggestedName={manualName} />}
      {foods?.map(({ suggestion, id, amount, dish, portion, picked, skipped }, index) => {
        if (skipped) return null;
        const usesDish = !!suggestion.dish_id || !!dish;
        const other = !suggestion.recipe_id && !suggestion.dish_id && !suggestion.food_id;
        const portions = dish?.portions ?? suggestion.portions ?? [];
        const photo = suggestion.photo;
        const range = photoRange(suggestion, t, locale);
        return <View key={index} style={ui.record}>
          <Text style={styles.header}>{dish?.name_vi ?? suggestion.name}</Text>
          {photo?.question && <Text style={styles.body}>{t.nutrition.photo.questions[photo.question]}</Text>}
          {range && <Text accessibilityLiveRegion="polite" style={ui.calories}>{range}</Text>}
          {!!suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            {!photo && <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !dish }} disabled={busy}
              onPress={() => changeFood(index, { dish: undefined, portion: undefined,
                amount: other ? String(suggestion.amount_g ?? "") : amount })}
              style={[ui.rowAction, !dish && styles.controlSelected]}><Text style={ui.sectionText}>{suggestion.name}</Text></ButtonSurface>}
            {suggestion.alternatives.map(option => <ButtonSurface key={option.id} accessibilityRole="radio"
              accessibilityState={{ checked: dish?.id === option.id }} disabled={busy}
              onPress={() => photo ? model.revisePhoto(index, {
                dish_id: option.id, size: "medium", quantity: suggestion.quantity ?? 1, portion_factor: 1,
              }) : changeFood(index, { dish: option, portion: undefined, picked: undefined,
                amount: other && !dish ? String(suggestion.quantity ?? "") : amount })}
              style={[ui.rowAction, dish?.id === option.id && styles.controlSelected]}><Text style={ui.sectionText}>{option.name_vi}</Text></ButtonSurface>)}
          </View>}
          {photo && suggestion.dish_id ? <PhotoPortionControls key={suggestion.dish_id}
            item={suggestion} model={model} index={index} quantity={amount} /> : usesDish ? <>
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
          {!picked && ((usesDish && !photo) || (!usesDish && !!id) || !!suggestion.recipe_id) && <>
            <Text style={styles.body}>{suggestion.recipe_id ? t.recipes.quantity : copy.amount}{!usesDish && !suggestion.recipe_id && ` (${t.plan.gram})`}</Text>
            <TextInput accessibilityLabel={(suggestion.recipe_id ? t.recipes.quantity : copy.amount) + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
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
      {selectedFoods?.length === 0 && <Text style={styles.muted}>{foods?.length ? t.nutrition.allSkipped : copy.noSuggestions}</Text>}
      {!!selectedFoods?.length && model.photoReviewId && <ButtonSurface accessibilityRole="checkbox"
        disabled={busy || offline} accessibilityState={{ checked: model.photoReviewId === sharedReview }}
        style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => setSharedReview(model.photoReviewId === sharedReview ? undefined : model.photoReviewId)}>
        <Text style={styles.body}>{model.photoReviewId === sharedReview ? "☑ " : "☐ "}{t.feedback.corrections}</Text>
      </ButtonSurface>}
      {!!selectedFoods?.length && <Button title={copy.preview} disabled={busy || offline || selectedFoods.includes(undefined)}
        onPress={() => preview(undefined, undefined, undefined, sharedReview)} variant="secondary" />}
    </View>
    {draft && <View style={ui.form}>
      <Text accessibilityRole="header" style={styles.header}>{copy.preview}</Text>
      <Text style={styles.muted}>{draft.day}</Text>
      {draft.items.map((item, index) => {
        const nutrition = mealItemNutrition(item, t, locale);
        return <View key={index} style={ui.row}>
          <Text style={styles.body}>{item.food.name}</Text>
          <Text style={ui.label}>{item.food.recipe_id ? t.recipes.title : nutrition.source}</Text>
          <Text style={ui.label}>{number.format(item.amount)} {copy.units[item.food.unit]}</Text>
          <Text style={ui.calories}>{nutrition.energy}</Text>
          {!!nutrition.macros && <Text style={ui.label}>{nutrition.macros}</Text>}
        </View>;
      })}
      <Text style={ui.calories}>{number.format(draft.calories)} {t.plan.calorieUnit}</Text>
      <Button title={copy.confirmMeal} disabled={busy} onPress={() => finishMeal(draft, true)} />
      <Button title={copy.cancel} disabled={busy} onPress={() => finishMeal(draft, false)} variant="secondary" />
    </View>}
    {local && <View style={ui.form}>
      <Text accessibilityRole="header" style={styles.header}>{copy.preview}</Text>
      <Text style={styles.muted}>{local.body.day ?? confirmedDay}</Text>
      <Text style={styles.body}>{local.kind === "meal" ? local.name : local.meal.items.map(item => item.food.name).join(", ")}</Text>
      {localCalories != null && <Text style={ui.calories}>{number.format(localCalories)} {t.plan.calorieUnit}</Text>}
      <Notice text={t.nutrition.temporary} />
      <Button title={copy.confirmMeal} disabled={busy} onPress={savePending} />
      <Button title={copy.cancel} disabled={busy} variant="secondary" onPress={() => setPending(undefined)} />
    </View>}
    {!!model.error && <Notice text={model.error} alert />}
    {busy && <Notice text={copy.working} />}
  </JournalSheet>;
}

// nnkienn: các nút gửi cỡ và tùy chọn về máy chủ để tính lại
function PhotoPortionControls({ item, model, index, quantity }: {
  item: MealSuggestion; model: ReturnType<typeof useJournal>; index: number; quantity: string;
}) {
  const { t, number, styles, busy, revisePhoto, changeFood } = model;
  const [grams, setGrams] = useState("");
  const { selection, factors, options } = item.photo ?? {};
  if (!item.dish_id) return null;
  const base = { dish_id: item.dish_id, size: "medium" as const, options: selection?.options ?? [] };
  const count = Number(quantity.replace(",", "."));
  const measured = Number(grams.replace(",", "."));
  const valid = count > 0 && count <= 100;
  const size = selection?.portion_factor;
  return <View style={styles.row}>
    <Text style={styles.body}>{t.journal.amount}</Text>
    <TextInput accessibilityLabel={t.journal.amount} keyboardType="decimal-pad" value={quantity}
      onChangeText={amount => changeFood(index, { amount })} editable={!busy} style={styles.input} />
    {factors?.map(factor => <ButtonSurface key={factor} accessibilityRole="radio"
      accessibilityState={{ checked: size === factor }} disabled={busy || !valid}
      style={[styles.button, styles.secondary, size === factor && styles.controlSelected]}
      onPress={() => revisePhoto(index, { ...base, quantity: count, portion_factor: factor })}>
      <Text style={styles.body}>{t.nutrition.photo.factor.replace("{factor}", number.format(factor))}</Text>
    </ButtonSurface>)}
    {options?.map(option => {
      const active = base.options.includes(option.id);
      return <ButtonSurface key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: active }}
        style={[styles.button, styles.secondary, active && styles.controlSelected]} disabled={busy || !valid}
        onPress={() => revisePhoto(index, { ...base, ...(selection?.grams != null
          ? { quantity: 1, grams: selection.grams } : { quantity: count, portion_factor: size ?? 1 }),
          options: active ? base.options.filter(id => id !== option.id) : [...base.options, option.id] })}>
        <Text style={styles.body}>{option.name}</Text>
      </ButtonSurface>;
    })}
    <Text style={styles.body}>{t.nutrition.photo.measured} ({t.plan.gram})</Text>
    <TextInput accessibilityLabel={t.nutrition.photo.measured} keyboardType="decimal-pad" value={grams}
      onChangeText={setGrams} editable={!busy} style={styles.input} />
    <Button title={t.nutrition.photo.adjust} disabled={busy || !(measured > 0 && measured <= 3000)}
      onPress={() => revisePhoto(index, { ...base, quantity: 1, grams: measured })} />
  </View>;
}

// nnkienn: tải bữa đã xác nhận của đúng hồ sơ và chuyển cho luồng ăn lại hiện có
function QuickMeals({ profile, model, favorites }: { favorites?: boolean; profile: string; model: ReturnType<typeof useJournal> }) {
  const { t, styles, ui, today, number, repeat } = model;
  const [meals, setMeals] = useState<Meal[]>([]);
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
  if (!meals.length) return null;
  return <View style={ui.record}>
    <Text accessibilityRole="header" style={styles.header}>{favorites ? t.nutrition.favoriteMeals : t.nutrition.recentMeals}</Text>
    {meals.map(meal => <ButtonSurface key={meal.id} onPress={() => repeat(meal, today)} style={ui.mealRow}>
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

  return <View style={ui.form}>
    <Text style={styles.muted}>{copy.barcodeHint}</Text>
    {camera === "barcode" ? <>
      <CameraView facing="back" style={{ height: 230, borderRadius: 12, overflow: "hidden" }}
        barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
        onBarcodeScanned={lookup} onMountError={() => { setCamera(undefined); setError(copy.barcodeError); }} />
      <Button title={t.journal.cancel} variant="secondary" onPress={() => { scanned.current = true; setCamera(undefined); }} />
    </> : <Button title={loading ? t.loading : copy.scanBarcode} disabled={busy || loading} variant="secondary"
      onPress={() => {
        scanned.current = false;
        setMissing(undefined);
        setProduct(undefined);
        setError("");
        void openCamera("barcode");
      }} />}
    {!!error && <Notice text={error} alert />}
    {product && <>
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
    {missing && <Notice text={copy.barcodeMissing} />}
    <View style={camera ? { display: "none" } : undefined}>
      <ManualMeal key={missing?.data} busy={busy || loading} onPreview={preview} suggestedName={missing ? undefined : suggestedName}
        barcode={missing?.data} upc_e={missing?.type === "upc_e"} />
    </View>
  </View>;
}
