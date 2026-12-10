import { useState } from "react";
import { View } from "react-native";
import { mealItemNutrition, servingText } from "@nyxara-fit/shared";
import { Button, ButtonSurface, Notice } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { mealTypes, type useJournal } from "../hooks/use-journal";
import { DishPicker } from "./dish-picker";
import { JournalCamera } from "./journal-camera";
import { ManualMeal } from "./manual-meal";
import { JournalSheet } from "./journal-sheet";

// nnkienn: xem trước món, ảnh hoặc bữa ăn lại trước khi lưu
export function MealEntrySheet({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    t, copy, locale, ui, styles, theme, number, dialog, busy, draft, pending, day, mealType, setMealType,
    closeComposer, camera, setCamera, openCamera, recognizePhoto, mealText, setMealText, analyze,
    foods, changeFood, preview, finishMeal, offline, dishSeed, previewDish, savePending, setPending, review,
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
      {!camera && <DishPicker key={dishSeed?.id ?? "search"} seed={dishSeed} busy={busy} offline={offline} onPick={previewDish} onEstimate={preview} onManual={setManualName} />}
      {!offline && !camera && !dishSeed && <ManualMeal busy={busy} onPreview={preview} suggestedName={manualName} />}
      {foods?.map(({ suggestion, id, amount, dish, portion }, index) => {
        const usesDish = !!suggestion.dish_id || !!suggestion.alternatives?.length;
        const portions = dish?.portions ?? suggestion.portions ?? [];
        return <View key={index} style={ui.record}>
          <Text style={styles.header}>{dish?.name_vi ?? suggestion.name}</Text>
          {!!suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !dish }} disabled={busy}
              onPress={() => changeFood(index, { dish: undefined, portion: undefined })}
              style={[ui.rowAction, !dish && styles.controlSelected]}><Text style={ui.sectionText}>{suggestion.name}</Text></ButtonSurface>
            {suggestion.alternatives.map(option => <ButtonSurface key={option.id} accessibilityRole="radio"
              accessibilityState={{ checked: dish?.id === option.id }} disabled={busy}
              onPress={() => changeFood(index, { dish: option, portion: undefined })}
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
          </> : <>
            {!suggestion.food_id && suggestion.candidates?.map(candidate => <ButtonSurface key={candidate.id} accessibilityRole="radio"
              accessibilityState={{ checked: id === candidate.id }} disabled={busy}
              onPress={() => changeFood(index, { id: candidate.id })} style={[ui.rowAction, id === candidate.id && styles.controlSelected]}>
              <Text style={ui.sectionText}>{candidate.label.name}</Text>
            </ButtonSurface>)}
            {!suggestion.food_id && !suggestion.candidates?.length && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
            {!!suggestion.portion_text && <Text style={styles.muted}>{suggestion.portion_text}</Text>}
          </>}
          <Text style={styles.body}>{copy.amount}{!usesDish && ` (${t.plan.gram})`}</Text>
          <TextInput accessibilityLabel={copy.amount + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
            value={amount} onChangeText={value => changeFood(index, { amount: value })} editable={!busy} style={styles.input} />
        </View>;
      })}
      {foods?.length === 0 && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
      {!!foods?.length && <Button title={copy.preview} disabled={busy || offline || foods.some(food => {
        const amount = Number(food.amount.replace(",", "."));
        const usesDish = !!food.suggestion.dish_id || !!food.suggestion.alternatives?.length;
        return !(amount > 0 && amount <= (usesDish ? 100 : 3000)) || (usesDish ? !food.portion : !food.id);
      })} onPress={() => preview()} variant="secondary" />}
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
