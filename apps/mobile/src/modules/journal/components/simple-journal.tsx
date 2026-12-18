import { mealItemNutrition, type MealSuggestion } from "@nyxara-fit/shared";
import { useState } from "react";
import { useRecipes } from "./recipes";
import { router } from "expo-router";
import { View } from "react-native";
import { Text,TextInput } from "@/components/ui/typography";
import { ButtonSurface,Button,Notice,Screen } from "@/components/ui/primitives";
import { JournalCamera } from "./journal-camera";

import { type useJournal } from "../hooks/use-journal";

// nnkienn: ghép các bước ghi bữa của chế độ Đơn giản
export function SimpleJournal({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    foods, foodIndex, setError, draft, cancelSimpleDraft, setFoodIndex, setFoods, describeMeal, message, undoable,
    setDescribeMeal, easy, dialog, styles, top, error, copy, busy, finishMeal, undo, changeFood, t, preview,
    mealText, setMealText, ui, analyze, mealType, setMealType, mealSlotTypes,
  } = model;
    const { recipes, error: recipeError } = useRecipes(model.profileId);
    const [recipeId, setRecipeId] = useState("");
    const [chooseInput, setChooseInput] = useState(false);
    const recipe = recipes?.find(row => row.id === recipeId);
    const food = foods?.[foodIndex];
    const isRecipe = food?.suggestion.item_kind === "recipe" || !!food?.suggestion.recipe_id;
    const amountLabel = isRecipe ? easy.recipes.quantity : easy.meal.amount;
    const choices = food?.suggestion.candidates ?? [];
    const quantity = Number(food?.amount.replace(",", "."));
    const dish = food?.suggestion.item_kind === "dish" || !!(food?.suggestion.dish_id || food?.suggestion.alternatives?.length);
    const portions = food?.dish?.portions ?? food?.suggestion.portions;
    const maxQty = food?.suggestion.max_quantity ?? (isRecipe ? 20 : dish ? 100 : 3000);
    const reviewable = food?.suggestion.is_reviewable ?? Boolean(isRecipe || dish || food?.suggestion.food_id || choices.length);
    const valid = isRecipe ? quantity > 0 && quantity <= maxQty : (dish ? !!food?.portion : !!food?.id) && quantity >= .01 && quantity <= maxQty;
    const lastFood = foodIndex === (foods?.length ?? 0) - 1;
    const photoFood = food?.suggestion.photo && !draft && !message && !undoable ? food : undefined;
    // nnkienn: quay lại từng bước mà không xóa bản nháp hay bữa đã lưu
    function goBack() {
      setError("");
      if (draft) void cancelSimpleDraft(draft);
      else if (foods) {
        if (foodIndex > 0) setFoodIndex(foodIndex - 1);
        else if (model.review) model.closeComposer();
        else setFoods(undefined);
      } else if (describeMeal && !message && !undoable) setDescribeMeal(false);
      else if (chooseInput) setChooseInput(false);
      else router.dismissTo("/");
    }
    const title = draft ? easy.meal.confirm : undoable ? easy.meal.saved : message || (foods
      ? easy.meal.review : describeMeal ? easy.meal.describe : easy.meal.choose);
    return <Screen>
      {dialog}
      <View style={[styles.panel, { marginTop: top }]}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {error ? <Notice text={error} alert large /> : null}
        {model.camera === "meal" ? <JournalCamera large onCapture={file => model.recognizePhoto("meal", file)}
          onClose={() => model.setCamera(undefined)} disabled={busy} /> : draft ? <>
          <Text style={styles.simpleBody}>{draft.items.map(item => `${item.food.name} · ${item.amount} ${copy.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, model.locale, true).source}`).join(", ")}</Text>
          <Text style={styles.simpleBody}>{easy.meal.confirmHint}</Text>
          <Button title={copy.save} large busy={busy} onPress={() => finishMeal(draft, true)} />
        </> : undoable ? <>
          <Text style={styles.simpleBody}>{undoable.items.map(item => `${item.food.name} · ${item.amount} ${copy.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, model.locale, true).source}`).join(", ")}</Text>
          <Button title={easy.meal.cancel} variant="destructive" large busy={busy} onPress={() => undo(undoable)} />
        </> : message ? null : photoFood ? <SimplePhotoReview key={photoFood.suggestion.photo?.item_id}
          model={model} suggestion={photoFood.suggestion} picked={photoFood.picked?.display.amount}
          next={skip => {
            if (skip && lastFood && !foods?.some((item, index) => index !== foodIndex && !item.skipped)) {
              setFoods(undefined);
              return;
            }
            if (skip) changeFood(foodIndex, { skipped: true });
            if (lastFood) preview(undefined, undefined, skip ? foodIndex : undefined);
            else setFoodIndex(foodIndex + 1);
          }} /> : foods ? food && reviewable ? <>
          <Text style={styles.simpleBody}>{food.dish?.name_vi ?? food.suggestion.name}</Text>
          {!!food.suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !food.dish }} disabled={busy}
              onPress={() => changeFood(foodIndex, { dish: undefined, portion: undefined })}
              style={[styles.button, styles.secondary, styles.large, !food.dish && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{food.suggestion.name}</Text>
            </ButtonSurface>
            {food.suggestion.alternatives.map(item => <ButtonSurface key={item.id} accessibilityRole="radio"
              accessibilityState={{ checked: food.dish?.id === item.id }} disabled={busy}
              onPress={() => changeFood(foodIndex, { dish: item, portion: item.portions[item.default_portion_index ?? 0] })}
              style={[styles.button, styles.secondary, styles.large, food.dish?.id === item.id && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{item.name_vi}</Text>
            </ButtonSurface>)}
          </View>}
          {!dish && !isRecipe && !food.suggestion.food_id && <View accessibilityRole="radiogroup" accessibilityLabel={easy.meal.select} style={styles.row}>
            {choices.map(choice => <ButtonSurface key={choice.id} accessibilityRole="radio" accessibilityState={{ checked: food.id === choice.id }}
              disabled={busy} onPress={() => changeFood(foodIndex, { id: choice.id })}
              style={[styles.button, styles.secondary, styles.large, food.id === choice.id && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{choice.label.name}</Text>
            </ButtonSurface>)}
          </View>}
          {dish && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.size} style={styles.row}>
            {portions?.map(part => <ButtonSurface key={part.unit + part.size} accessibilityRole="radio"
              accessibilityState={{ checked: food.portion === part }} onPress={() => changeFood(foodIndex, { portion: part })}
              disabled={busy} style={[styles.button, styles.secondary, styles.large, food.portion === part && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{part.unit} {t.nutrition.sizes[part.size]}</Text>
            </ButtonSurface>)}
          </View>}
          {food.suggestion.portion_text && <Text style={styles.simpleBody}>{food.suggestion.portion_text}</Text>}
          <Text style={styles.simpleBody}>{amountLabel}</Text>
          <TextInput accessibilityLabel={amountLabel} keyboardType="decimal-pad" maxLength={8} editable={!busy}
            style={[styles.input, styles.simpleInput]} value={food.amount} onChangeText={amount => changeFood(foodIndex, { amount })} />
          <Button title={t.coach.continue} large busy={busy} disabled={!valid}
            onPress={() => { if (lastFood) preview(); else setFoodIndex(foodIndex + 1); }} />
        </> : <Text style={styles.simpleBody}>{easy.meal.noMatch}</Text> : describeMeal ? <>
          {!!recipeError && <Notice text={recipeError} alert large />}
          {!!recipes?.length && <View accessibilityRole="radiogroup" accessibilityLabel={easy.recipes.title} style={styles.row}>
            <Text style={styles.simpleBody}>{easy.recipes.title}</Text>
            {[{ id: "", name: easy.recipes.other }, ...recipes].map(row => <ButtonSurface key={row.id}
              accessibilityRole="radio" accessibilityState={{ checked: row.id === recipeId }} disabled={busy}
              onPress={() => setRecipeId(row.id)} style={[styles.button, styles.secondary, styles.large,
                recipeId === row.id && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{row.name}</Text>
            </ButtonSurface>)}
          </View>}
          {!recipe && <><Text style={styles.simpleBody}>{easy.meal.input}</Text>
          <TextInput accessibilityLabel={easy.meal.input} placeholder={easy.meal.example} multiline maxLength={800}
            value={mealText} onChangeText={setMealText} editable={!busy} style={[styles.input, ui.mealText, styles.simpleInput]} /></>}
          <Button title={copy.logMeal} large busy={busy} disabled={!recipe && !mealText.trim()} onPress={() => {
            if (!recipe) return analyze();
            setError("");
            setFoodIndex(0);
            setFoods([{ suggestion: { name: recipe.name, recipe_id: recipe.id, item_kind: "recipe", is_reviewable: true, initial_amount: 1, max_quantity: 20 }, id: "", amount: "1" }]);
          }} />
        </> : chooseInput ? <>
          <Text style={styles.simpleBody}>{copy.mealPhotoHint}</Text>
          <Button title={copy.mealPhoto} large busy={busy} onPress={() => model.openCamera("meal")} />
          <Button title={easy.meal.input} large variant="secondary" onPress={() => setDescribeMeal(true)} />
        </> : <>
          <View accessibilityRole="radiogroup" accessibilityLabel={easy.meal.choose} style={styles.row}>
            {mealSlotTypes.map(type => <ButtonSurface key={type} accessibilityRole="radio" accessibilityState={{ checked: mealType === type }}
              onPress={() => setMealType(type)} style={[styles.button, styles.secondary, styles.large, mealType === type && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{copy.mealTypes[type]}</Text>
            </ButtonSurface>)}
          </View>
          <Button title={t.coach.continue} large disabled={!mealType} onPress={() => setChooseInput(true)} />
        </>}
        {!model.camera && !photoFood && (!chooseInput || describeMeal || draft || message || undoable || foods) &&
          <Button title={easy.back} large variant="secondary" disabled={busy} onPress={goBack} />}
      </View>
    </Screen>;
}

// nnkienn: một câu hỏi và tối đa hai nút ở mỗi bước duyệt ảnh
function SimplePhotoReview({ model, suggestion, picked, next }: {
  model: ReturnType<typeof useJournal>; suggestion: MealSuggestion; picked?: number; next: (skip: boolean) => void;
}) {
  const { busy, easy, foodIndex, number, styles, t, revisePhoto, quotePhoto } = model;
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const photo = suggestion.photo;
  const grams = Number(amount.replace(",", "."));
  const portion = picked ?? suggestion.amount_g;
  const dish = suggestion.dish_id;
  const ready = photo?.selection || picked != null;
  const alternative = !editing && dish && photo?.question === "identity" ? suggestion.alternatives?.[0] : undefined;
  const question = editing ? t.nutrition.photo.questions.portion
    : photo?.question && picked == null ? t.nutrition.photo.questions[photo.question] : easy.mealPhoto.review;
  return <>
    <Text style={styles.simpleBody}>{suggestion.name}{portion == null ? "" : ` · ${number.format(portion)} ${t.plan.gram}`}</Text>
    <Text style={styles.simpleBody}>{question}</Text>
    {editing && <TextInput accessibilityLabel={easy.meal.amount} keyboardType="decimal-pad"
      style={[styles.input, styles.simpleInput]} maxLength={8} editable={!busy} value={amount} onChangeText={setAmount} />}
    <Button large busy={busy}
      title={editing ? t.coach.continue : ready ? easy.mealPhoto.use : dish ? easy.mealPhoto.edit : easy.mealPhoto.estimate}
      disabled={editing && !(grams > 0 && grams <= 3000)} onPress={() => {
        if (editing) {
          if (dish) revisePhoto(foodIndex, {
            dish_id: dish, size: suggestion.default_size ?? "medium", quantity: 1, grams, options: photo?.selection?.options,
          });
          else quotePhoto(foodIndex, grams);
          setEditing(false);
        } else if (ready) next(false);
        else if (dish) setEditing(true);
        else quotePhoto(foodIndex);
      }} />
    <Button large variant="secondary" disabled={busy}
      title={alternative?.name_vi ?? (editing ? easy.back : ready ? easy.mealPhoto.edit : easy.mealPhoto.skip)}
      onPress={() => {
        if (alternative) revisePhoto(foodIndex, {
          dish_id: alternative.id, size: suggestion.default_size ?? "medium", quantity: suggestion.initial_amount ?? suggestion.quantity ?? 1, portion_factor: 1,
        });
        else if (editing) setEditing(false);
        else if (ready) setEditing(true);
        else next(true);
      }} />
  </>;
}
