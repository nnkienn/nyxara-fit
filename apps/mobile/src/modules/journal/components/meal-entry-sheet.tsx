import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiData, mealItemNutrition, servingText } from "@nyxara-fit/shared";
import { nativeApiForProfile, nativeError } from "@/client/api";
import { Button, ButtonSurface, Notice } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { mealTypes, type Meal, type useJournal } from "../hooks/use-journal";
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
      {!dishSeed && (camera === "meal" ? <JournalCamera onCapture={photo => recognizePhoto("meal", photo)}
        onClose={() => setCamera(undefined)} disabled={busy || model.syncing} />
        : <><Text style={styles.muted}>{copy.mealPhotoHint}</Text>
          <Button title={copy.mealPhoto} onPress={() => openCamera("meal")} disabled={busy} variant="secondary" /></>)}
      {!offline && !dishSeed && <>
        <Text style={styles.body}>{copy.mealInput}</Text>
        <TextInput accessibilityLabel={copy.mealInput} placeholder={copy.mealExample} placeholderTextColor={theme.muted} multiline maxLength={800}
          value={mealText} onChangeText={setMealText} editable={!busy} style={[styles.input, ui.mealText]} />
        <Button title={copy.analyze} disabled={busy || !mealText.trim()} onPress={analyze} />
      </>}
      {!offline && !camera && !dishSeed && !busy && !draft && !pending && !review && !foods?.length && model.profileId &&
        <RecentMeals key={model.profileId} profile={model.profileId} model={model} />}
      {!camera && <DishPicker key={dishSeed?.id ?? "search"} seed={dishSeed} busy={busy} offline={offline} onPick={previewDish} onEstimate={preview} onManual={setManualName} />}
      {!offline && !camera && !dishSeed && <ManualMeal busy={busy} onPreview={preview} suggestedName={manualName} />}
      {foods?.map(({ suggestion, id, amount, dish, portion, picked, skipped }, index) => {
        if (skipped) return null;
        const usesDish = !!suggestion.dish_id || !!dish;
        const other = !suggestion.dish_id && !suggestion.food_id;
        const portions = dish?.portions ?? suggestion.portions ?? [];
        return <View key={index} style={ui.record}>
          <Text style={styles.header}>{dish?.name_vi ?? suggestion.name}</Text>
          {!!suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !dish }} disabled={busy}
              onPress={() => changeFood(index, { dish: undefined, portion: undefined,
                amount: other ? String(suggestion.amount_g ?? "") : amount })}
              style={[ui.rowAction, !dish && styles.controlSelected]}><Text style={ui.sectionText}>{suggestion.name}</Text></ButtonSurface>
            {suggestion.alternatives.map(option => <ButtonSurface key={option.id} accessibilityRole="radio"
              accessibilityState={{ checked: dish?.id === option.id }} disabled={busy}
              onPress={() => changeFood(index, { dish: option, portion: undefined, picked: undefined,
                amount: other && !dish ? String(suggestion.quantity ?? "") : amount })}
              style={[ui.rowAction, dish?.id === option.id && styles.controlSelected]}><Text style={ui.sectionText}>{option.name_vi}</Text></ButtonSurface>)}
          </View>}
          {usesDish ? <>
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
          {!picked && (usesDish || !!id) && <>
            <Text style={styles.body}>{copy.amount}{!usesDish && ` (${t.plan.gram})`}</Text>
            <TextInput accessibilityLabel={copy.amount + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
              value={amount} onChangeText={value => changeFood(index, { amount: value })} editable={!busy} style={styles.input} />
          </>}
          {other && !dish && <View style={picked ? { display: "none" } : undefined}>
            <OtherDish name={suggestion.name} busy={busy} offline={offline} onStart={() => changeFood(index, { id: "" })}
              onPick={(item, display) => changeFood(index, { picked: { item, display } })} />
          </View>}
          {other && <Button title={t.nutrition.skipDish} disabled={busy} variant="secondary"
            onPress={() => changeFood(index, { skipped: true })} />}
        </View>;
      })}
      {selectedFoods?.length === 0 && <Text style={styles.muted}>{foods?.length ? t.nutrition.allSkipped : copy.noSuggestions}</Text>}
      {!!selectedFoods?.length && <Button title={copy.preview} disabled={busy || offline || selectedFoods.includes(undefined)}
        onPress={() => preview()} variant="secondary" />}
    </View>
    {draft && <View style={ui.form}>
      <Text accessibilityRole="header" style={styles.header}>{copy.preview}</Text>
      <Text style={styles.muted}>{draft.day}</Text>
      {draft.items.map((item, index) => {
        const nutrition = mealItemNutrition(item, t, locale);
        return <View key={index} style={ui.row}>
          <Text style={styles.body}>{item.food.name}</Text>
          <Text style={ui.label}>{nutrition.source}</Text>
          <Text style={ui.label}>{number.format(item.amount)} {copy.units[item.food.unit]}</Text>
          <Text style={ui.calories}>{nutrition.energy}</Text>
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

// nnkienn: tải bữa đã xác nhận của đúng hồ sơ và chuyển cho luồng ăn lại hiện có
function RecentMeals({ profile, model }: { profile: string; model: ReturnType<typeof useJournal> }) {
  const { t, styles, ui, today, number, repeat } = model;
  const [meals, setMeals] = useState<Meal[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void nativeApiForProfile(profile).GET("/meals/recent", { params: { query: { limit: 5 } }, signal }).then(apiData).then(result => {
      if (!signal.aborted) setMeals(result);
    }).catch(failure => {
      if (!signal.aborted) setError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [profile, t]);

  if (error) return <Notice text={error} alert />;
  if (!meals.length) return null;
  return <View style={ui.record}>
    <Text accessibilityRole="header" style={styles.header}>{t.nutrition.recentMeals}</Text>
    {meals.map(meal => <ButtonSurface key={meal.id} onPress={() => repeat(meal, today)} style={ui.mealRow}>
      <Text style={[styles.body, { flex: 1 }]}>{meal.items.map(item => item.food.name).join(", ")}</Text>
      <Text style={ui.calories}>{number.format(meal.calories)} {t.plan.calorieUnit}</Text>
      <Text style={ui.sectionText}>{t.nutrition.repeat}</Text>
    </ButtonSurface>)}
  </View>;
}
