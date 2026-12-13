import { mealItemNutrition } from "@nyxara-fit/shared";
import { useState } from "react";
import { useRecipes } from "./recipes";
import { router } from "expo-router";
import { View } from "react-native";
import { Text,TextInput } from "@/components/ui/typography";
import { ButtonSurface,Button,Notice,Screen } from "@/components/ui/primitives";

import { mealTypes,type useJournal } from "../hooks/use-journal";

// nnkienn: ghép các bước ghi bữa của chế độ Đơn giản
export function SimpleJournal({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    foods, foodIndex, setError, draft, cancelSimpleDraft, setFoodIndex, setFoods, describeMeal, message, undoable,
    setDescribeMeal, easy, dialog, styles, top, error, copy, busy, finishMeal, undo, changeFood, t, preview,
    mealText, setMealText, ui, analyze, mealType, setMealType,
  } = model;
    const { recipes, error: recipeError } = useRecipes(model.profileId);
    const [recipeId, setRecipeId] = useState("");
    const recipe = recipes?.find(row => row.id === recipeId);
    const food = foods?.[foodIndex];
    const isRecipe = !!food?.suggestion.recipe_id;
    const amountLabel = isRecipe ? easy.recipes.quantity : easy.meal.amount;
    const choices = food?.suggestion.candidates ?? [];
    const quantity = Number(food?.amount.replace(",", "."));
    const dish = !!(food?.suggestion.dish_id || food?.suggestion.alternatives?.length);
    const portions = food?.dish?.portions ?? food?.suggestion.portions;
    const valid = isRecipe ? quantity > 0 && quantity <= 20 : (dish ? !!food?.portion : !!food?.id) && quantity >= .01 && quantity <= (dish ? 100 : 3000);
    const lastFood = foodIndex === (foods?.length ?? 0) - 1;
    // nnkienn: quay lại từng bước mà không xóa bản nháp hay bữa đã lưu
    function goBack() {
      setError("");
      if (draft) void cancelSimpleDraft(draft);
      else if (foods) {
        if (foodIndex > 0) setFoodIndex(foodIndex - 1);
        else if (model.review) model.closeComposer();
        else setFoods(undefined);
      } else if (describeMeal && !message && !undoable) setDescribeMeal(false);
      else router.dismissTo("/");
    }
    const title = draft ? easy.meal.confirm : undoable ? easy.meal.saved : message || (foods
      ? easy.meal.review : describeMeal ? easy.meal.describe : easy.meal.choose);
    return <Screen>
      {dialog}
      <View style={[styles.panel, { marginTop: top }]}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {error ? <Notice text={error} alert large /> : null}
        {draft ? <>
          <Text style={styles.simpleBody}>{draft.items.map(item => `${item.food.name} · ${item.amount} ${copy.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, model.locale, true).source}`).join(", ")}</Text>
          <Text style={styles.simpleBody}>{easy.meal.confirmHint}</Text>
          <Button title={copy.save} large busy={busy} onPress={() => finishMeal(draft, true)} />
        </> : undoable ? <>
          <Text style={styles.simpleBody}>{undoable.items.map(item => `${item.food.name} · ${item.amount} ${copy.units[item.food.unit]} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, model.locale, true).source}`).join(", ")}</Text>
          <Button title={easy.meal.cancel} variant="destructive" large busy={busy} onPress={() => undo(undoable)} />
        </> : message ? null : foods ? food && (isRecipe || dish || food.suggestion.food_id || choices.length) ? <>
          <Text style={styles.simpleBody}>{food.dish?.name_vi ?? food.suggestion.name}</Text>
          {!!food.suggestion.alternatives?.length && <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.alternatives} style={styles.row}>
            <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked: !food.dish }} disabled={busy}
              onPress={() => changeFood(foodIndex, { dish: undefined, portion: undefined })}
              style={[styles.button, styles.secondary, styles.large, !food.dish && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{food.suggestion.name}</Text>
            </ButtonSurface>
            {food.suggestion.alternatives.map(item => <ButtonSurface key={item.id} accessibilityRole="radio"
              accessibilityState={{ checked: food.dish?.id === item.id }} disabled={busy}
              onPress={() => changeFood(foodIndex, { dish: item, portion: undefined })}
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
            setFoods([{ suggestion: { name: recipe.name, recipe_id: recipe.id }, id: "", amount: "1" }]);
          }} />
        </> : <>
          <View accessibilityRole="radiogroup" accessibilityLabel={easy.meal.choose} style={styles.row}>
            {mealTypes.map(type => <ButtonSurface key={type} accessibilityRole="radio" accessibilityState={{ checked: mealType === type }}
              onPress={() => setMealType(type)} style={[styles.button, styles.secondary, styles.large, mealType === type && styles.controlSelected]}>
              <Text style={styles.simpleBody}>{copy.mealTypes[type]}</Text>
            </ButtonSurface>)}
          </View>
          <Button title={t.coach.continue} large disabled={!mealType} onPress={() => setDescribeMeal(true)} />
        </>}
        <Button title={easy.back} large variant="secondary" disabled={busy} onPress={goBack} />
      </View>
    </Screen>;
}
