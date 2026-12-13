import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiData, mealItemNutrition, type components, type DraftItem, type MealItemDisplay } from "@nyxara-fit/shared";
import { nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import type { Meal } from "../hooks/use-journal";

type Recipe = components["schemas"]["PersonalRecipe"];
type Ingredient = components["schemas"]["RecipeIngredient"];
type Preview = (items: DraftItem[], names: MealItemDisplay[]) => void;

// nnkienn: giới hạn danh sách theo hồ sơ đang mở
export function useRecipes(profile?: string) {
  const { t } = useLanguage();
  const [recipes, setRecipes] = useState<Recipe[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    setRecipes(undefined);
    setError("");
    if (!profile) return;
    const controller = new AbortController();
    const { signal } = controller;
    void nativeApiForProfile(profile).GET("/recipes", { signal }).then(apiData).then(rows => {
      if (!signal.aborted) setRecipes(rows);
    }).catch(failure => {
      if (!signal.aborted) setError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [profile, t]);
  return { recipes, setRecipes, error };
}

// nnkienn: chọn số phần khi tìm theo tên hoặc mở danh sách món nhà
export function RecipePicker({ recipe, busy, preview }: { recipe: Recipe; busy: boolean; preview: Preview }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [amount, setAmount] = useState("1");
  const [open, setOpen] = useState(false);
  const quantity = Number(amount.replace(",", "."));
  const info = mealItemNutrition(recipe.serving, t, locale);
  return <View style={styles.row}>
    <Button title={recipe.name + " · " + t.recipes.perServing + " · " + info.energy} variant="secondary"
      disabled={busy} onPress={() => setOpen(!open)} />
    {open && <>
      {!!info.macros && <Text style={styles.body}>{info.macros}</Text>}
      <Text style={styles.body}>{t.recipes.quantity}</Text>
      <TextInput accessibilityLabel={t.recipes.quantity} style={styles.input} value={amount} editable={!busy}
        keyboardType="decimal-pad" maxLength={8} onChangeText={setAmount} />
      <Button title={t.journal.preview} disabled={busy || !(quantity > 0 && quantity <= 20)}
        onPress={() => preview([{ source: "recipe", recipe_id: recipe.id, quantity }],
          [{ name: recipe.name, amount: quantity, unit: t.journal.units.serving }])} />
    </>}
  </View>;
}

// nnkienn: sửa số phần và lượng nguyên liệu, gửi tham chiếu cho máy chủ
function RecipeForm({ profile, recipe, meal, onSave, cancel }: {
  profile: string; recipe?: Recipe; meal?: Meal; onSave: (row: Recipe) => void; cancel: () => void;
}) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const copy = t.recipes;
  const api = nativeApiForProfile(profile);
  const [name, setName] = useState(recipe?.name ?? "");
  const [count, setCount] = useState(String(recipe?.servings ?? 1));
  const [rows, setRows] = useState(() => (recipe?.items ?? []).map(item => ({ item, value: String(item.amount) })));
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Ingredient[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const servings = Number(count);
  const items = rows.map(({ item, value }) => ({ ref: item.ref, amount: Number(value.replace(",", ".")) }));
  const valid = name.trim() && Number.isInteger(servings) && servings >= 1 && servings <= 20 &&
    (meal || (items.length && items.every(row => row.amount > 0 && row.amount <= 3000)));

  // nnkienn: giữ nội dung biểu mẫu khi tra cứu hoặc lưu lỗi
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(nativeError(failure, t)); }
    finally { setBusy(false); }
  }

  // nnkienn: lấy thành phần của bữa đã lưu theo mã hoặc lưu các dòng đang sửa
  async function save() {
    const body = { name: name.trim(), servings, items };
    const result = recipe
      ? await api.PUT("/recipes/{recipe_id}", { body, params: { path: { recipe_id: recipe.id } } })
      : await api.POST("/recipes", { body: meal ? { name: name.trim(), servings, meal_id: meal.id } : body });
    onSave(apiData(result));
  }

  return <View style={styles.row}>
    <Text style={styles.body}>{copy.name}</Text>
    <TextInput accessibilityLabel={copy.name} value={name} onChangeText={setName} editable={!busy} maxLength={80} style={styles.input} />
    <Text style={styles.body}>{copy.servings}</Text>
    <TextInput accessibilityLabel={copy.servings} value={count} onChangeText={setCount} editable={!busy}
      keyboardType="number-pad" maxLength={2} style={styles.input} />
    {meal ? <Text style={styles.body}>{meal.items.map(item => item.food.name).join(", ")}</Text> : <>
      <Text style={styles.header}>{copy.ingredients} · {rows.length}/30</Text>
      {rows.map(({ item, value }, index) => <View key={index} style={styles.row}>
        <Text style={styles.body}>{item.label.name} ({t.journal.units[item.label.unit]})</Text>
        <TextInput accessibilityLabel={item.label.name + " " + t.journal.units[item.label.unit]} style={styles.input}
          value={value} editable={!busy} keyboardType="decimal-pad" maxLength={8}
          onChangeText={next => setRows(rows.map((row, i) => i === index ? { item, value: next } : row))} />
        <Button title={t.journal.remove} variant="secondary" disabled={busy}
          onPress={() => setRows(rows.filter((_, i) => i !== index))} />
      </View>)}
      {rows.length < 30 && <>
        <Text style={styles.muted}>{copy.hint}</Text>
        <TextInput accessibilityLabel={copy.search} placeholder={copy.search} value={query} maxLength={120}
          style={styles.input} editable={!busy} onChangeText={value => { setQuery(value); setMatches(undefined); }} />
        <Button title={copy.search} variant="secondary" disabled={busy || !query.trim()}
          onPress={() => run(async () => setMatches(apiData(await api.GET("/recipes/ingredients",
            { params: { query: { q: query.trim() } } }))))} />
        {matches?.length === 0 && <Text style={styles.body}>{copy.noMatch}</Text>}
        {matches?.map((item, i) => <Button key={i} variant="secondary" disabled={busy}
          title={"+ " + item.label.name + " · " + item.label.kcal + " " + t.plan.calorieUnit + " / " + item.label.reference_amount + " " + t.plan.gram}
          onPress={() => {
            setRows([...rows, { item, value: String(item.amount) }]);
            setMatches(undefined);
            setQuery("");
          }} />)}
      </>}
    </>}
    {!!error && <Notice text={error} alert />}
    <Button title={t.journal.save} busy={busy} disabled={!valid} onPress={() => run(save)} />
    <Button title={t.journal.cancel} variant="secondary" disabled={busy} onPress={cancel} />
  </View>;
}

// nnkienn: lưu nhanh bữa nhiều món từ thông báo hoặc lịch sử
export function SaveMealRecipe({ profile, meal }: { profile: string; meal: Meal }) {
  const { t } = useLanguage();
  const [state, setState] = useState<"idle" | "editing" | "saved">("idle");
  if (meal.items.length < 2) return null;
  if (state === "saved") return <Notice text={t.recipes.saved} />;
  return state === "editing" ? <RecipeForm profile={profile} meal={meal} cancel={() => setState("idle")} onSave={() => setState("saved")} />
    : <Button title={t.recipes.fromMeal} variant="secondary" onPress={() => setState("editing")} />;
}

// nnkienn: quản lý và chọn món nhà trong bảng ghi bữa
export function RecipeBook({ profile, preview, busy }: { profile: string; preview: Preview; busy: boolean }) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const { recipes, setRecipes, error } = useRecipes(profile);
  const [confirm, dialog] = useConfirmDialog();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | "new">();
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");

  // nnkienn: xác nhận xoá trong đúng phiên, báo lỗi để thử lại
  async function remove(row: Recipe) {
    const result = await confirm({ title: t.recipes.confirmDelete, detail: row.name + " · " + t.recipes.deleteHint,
      cancelLabel: t.journal.cancel, actionLabel: t.journal.remove, destructive: true });
    if (result !== "confirmed") return;
    setRemoving(true);
    setFailure("");
    try {
      apiData(await nativeApiForProfile(profile).DELETE("/recipes/{recipe_id}", { params: { path: { recipe_id: row.id } } }));
      setRecipes(recipes?.filter(item => item.id !== row.id));
      setMessage(t.recipes.removed);
    } catch (reason) { setFailure(nativeError(reason, t)); }
    finally { setRemoving(false); }
  }

  return <View style={styles.row}>
    {dialog}
    <Button title={t.recipes.title} variant="secondary" disabled={busy || removing} onPress={() => setOpen(!open)} />
    {open && <>
      {!!(error || failure) && <Notice text={error || failure} alert />}
      {editing ? <RecipeForm profile={profile} recipe={editing === "new" ? undefined : editing}
        cancel={() => setEditing(undefined)} onSave={row => {
          setRecipes([row, ...(recipes ?? []).filter(item => item.id !== row.id)]);
          setEditing(undefined);
          setMessage(t.recipes.saved);
        }} /> : <>
        {!!message && <Notice text={message} />}
        {recipes?.length === 0 && <Text style={styles.body}>{t.recipes.empty}</Text>}
        <Button title={t.recipes.create} disabled={busy || removing || !recipes} onPress={() => setEditing("new")} />
        {recipes?.map(row => <View key={row.id} style={styles.panel}>
          <RecipePicker recipe={row} busy={busy || removing} preview={preview} />
          <Button title={t.journal.edit} variant="secondary" disabled={busy || removing} onPress={() => setEditing(row)} />
          <Button title={t.journal.remove} variant="destructive" disabled={busy || removing} onPress={() => remove(row)} />
        </View>)}
      </>}
    </>}
  </View>;
}
