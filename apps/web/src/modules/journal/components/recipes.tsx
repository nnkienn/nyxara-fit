import { useEffect, useState, type FormEvent } from "react";
import { apiData, mealItemNutrition, type components, type DraftItem, type MealItemDisplay } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useMealActions } from "../use-meal-actions";

type Recipe = components["schemas"]["PersonalRecipe"];
type Ingredient = components["schemas"]["RecipeIngredient"];
type PickRecipe = (item: DraftItem, display: MealItemDisplay) => void;

// nnkienn: đọc danh sách riêng mỗi lần mở ghi bữa
export function useRecipes() {
  const { t } = useFitCopy();
  const [recipes, setRecipes] = useState<Recipe[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void browserApi.GET("/recipes", { signal }).then(apiData).then(rows => {
      if (!signal.aborted) setRecipes(rows);
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
    });
    return () => controller.abort();
  }, [t]);
  return { recipes, setRecipes, error };
}

// nnkienn: dùng cùng ô số phần cho danh sách riêng và kết quả tìm món
export function RecipePicker({ recipe, busy, onPick }: { recipe: Recipe; busy: boolean; onPick: PickRecipe }) {
  const { t, locale } = useFitCopy();
  const [open, setOpen] = useState(false);
  const nutrition = mealItemNutrition(recipe.serving, t, locale);
  return <div className="fit-recipe-card" data-open={open || undefined}>
    <button type="button" className="fit-recipe-row" aria-expanded={open} disabled={busy}
      onClick={() => setOpen(current => !current)}>
      <span>
        <strong>{recipe.name}</strong>
        <small>{t.recipes.perServing} · {nutrition.energy}{nutrition.macros ? ` · ${nutrition.macros}` : ""}</small>
      </span>
      <NavIcon name={open ? "close" : "plus"} />
    </button>
    {open && <form className="flow fit-recipe-form" onSubmit={event => {
      event.preventDefault();
      const quantity = Number(new FormData(event.currentTarget).get("quantity"));
      onPick({ source: "recipe", recipe_id: recipe.id, quantity },
        { name: recipe.name, amount: quantity, unit: t.journal.units.serving });
    }}>
      <label>{t.recipes.quantity}<input name="quantity" type="number" inputMode="decimal" required autoFocus
        defaultValue="1" min=".01" max="20" step="any" /></label>
      <button className="button" disabled={busy}>{t.journal.preview}</button>
    </form>}
  </div>;
}

// nnkienn: tạo từ bữa hoặc sửa nguyên liệu qua mã nguồn, không gửi số dinh dưỡng
function RecipeForm({ recipe, meal, onSave, cancel }: {
  recipe?: Recipe; meal?: components["schemas"]["Meal"]; onSave: (saved: Recipe) => void; cancel: () => void;
}) {
  const { t } = useFitCopy();
  const copy = t.recipes;
  const { run, busy, error } = useMealActions();
  const [items, setItems] = useState(recipe?.items ?? []);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Ingredient[]>();

  // nnkienn: gửi tên và số phần cùng bữa gốc hoặc các dòng đã chọn
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name")).trim();
    const servings = Number(fields.get("servings"));
    const body = { name, servings, items: items.map(({ ref, amount }) => ({ ref, amount })) };
    void run(async () => {
      const result = recipe
        ? await browserApi.PUT("/recipes/{recipe_id}", { body, params: { path: { recipe_id: recipe.id } } })
        : await browserApi.POST("/recipes", { body: meal ? { name, servings, meal_id: meal.id } : body });
      onSave(apiData(result));
    });
  }

  return <div className="flow">
    <form className="flow" onSubmit={submit}>
      <label>{copy.name}<input name="name" maxLength={80} required pattern=".*\S.*" defaultValue={recipe?.name} /></label>
      <label>{copy.servings}<input name="servings" type="number" min="1" max="20" required defaultValue={recipe?.servings ?? 1} /></label>
      {meal ? <p>{meal.items.map(item => item.food.name).join(", ")}</p> : <>
        <strong>{copy.ingredients} · {items.length}/30</strong>
        {items.map((item, index) => <div className="actions" key={index}>
          <label>{item.label.name} ({t.journal.units[item.label.unit]})
            <input type="number" min=".01" step="any" max="3000" required inputMode="decimal" value={item.amount || ""}
              onChange={event => setItems(items.map((row, i) => i === index ? { ...row, amount: Number(event.target.value) } : row))} />
          </label>
          <button type="button" className="secondary" disabled={busy}
            onClick={() => setItems(items.filter((_, i) => i !== index))}>{t.journal.remove}</button>
        </div>)}
      </>}
      <div className="actions">
        <button className="button" disabled={busy || (!meal && !items.length)}>{t.journal.save}</button>
        <button type="button" className="secondary" onClick={cancel} disabled={busy}>{t.journal.cancel}</button>
      </div>
    </form>
    {!meal && items.length < 30 && <>
      <p className="muted">{copy.hint}</p>
      <form className="flow" onSubmit={event => {
        event.preventDefault();
        void run(async () => setMatches(apiData(await browserApi.GET("/recipes/ingredients",
          { params: { query: { q: query.trim() } } }))));
      }}>
        <label>{copy.search}<input type="search" maxLength={120} required value={query}
          disabled={busy} onChange={event => { setQuery(event.target.value); setMatches(undefined); }} /></label>
        <button className="secondary" disabled={busy || !query.trim()}>{copy.search}</button>
      </form>
      {matches?.length === 0 && <p>{copy.noMatch}</p>}
      {matches?.map((row, i) => <button key={i} type="button" className="secondary" disabled={busy}
        onClick={() => { setItems([...items, row]); setMatches(undefined); setQuery(""); }}>
        + {row.label.name} · {row.label.kcal} {t.plan.calorieUnit} / {row.label.reference_amount} {t.plan.gram}
      </button>)}
    </>}
    {error && <Notice status="alert">{error}</Notice>}
  </div>;
}

// nnkienn: lưu nhanh ngay sau xác nhận hoặc từ chi tiết bữa theo cờ can_save_as_recipe từ backend
export function SaveMealRecipe({ meal }: { meal: components["schemas"]["Meal"] }) {
  const { t } = useFitCopy();
  const [state, setState] = useState<"idle" | "editing" | "saved">("idle");
  if (!meal.can_save_as_recipe) return null;
  if (state === "saved") return <Notice>{t.recipes.saved}</Notice>;
  return state === "editing" ? <RecipeForm meal={meal} cancel={() => setState("idle")} onSave={() => setState("saved")} />
    : <button className="secondary fit-meal-save-recipe" type="button" onClick={() => setState("editing")}>
      <NavIcon name="bowl" /><span>{t.recipes.fromMeal}</span>
    </button>;
}

// nnkienn: quản lý món riêng trong biểu mẫu ghi bữa tiêu chuẩn
export function RecipeBook({ onPick }: { onPick: PickRecipe }) {
  const { t } = useFitCopy();
  const { recipes, setRecipes, error } = useRecipes();
  const { requestConfirmation, confirmation } = useConfirmation();
  const actions = useMealActions();
  const [editing, setEditing] = useState<Recipe | "new">();
  const [message, setMessage] = useState("");

  // nnkienn: yêu cầu xác nhận trước khi xoá
  async function remove(row: Recipe) {
    if (!await requestConfirmation(t.recipes.confirmDelete, t.journal.remove, true,
      { description: row.name + " · " + t.recipes.deleteHint })) return;
    void actions.run(async () => {
      apiData(await browserApi.DELETE("/recipes/{recipe_id}", { params: { path: { recipe_id: row.id } } }));
      setRecipes(recipes?.filter(item => item.id !== row.id));
      setMessage(t.recipes.removed);
    });
  }

  return <div className="flow">
    {confirmation}
    {(error || actions.error) && <Notice status="alert">{error || actions.error}</Notice>}
    {editing ? <RecipeForm recipe={editing === "new" ? undefined : editing} cancel={() => setEditing(undefined)}
      onSave={row => {
        setRecipes([row, ...(recipes ?? []).filter(item => item.id !== row.id)]);
        setEditing(undefined);
        setMessage(t.recipes.saved);
      }} /> : <>
      {message && <Notice>{message}</Notice>}
      {recipes?.length === 0 && <p>{t.recipes.empty}</p>}
      <button type="button" className="secondary" disabled={actions.busy || !recipes}
        onClick={() => setEditing("new")}>{t.recipes.create}</button>
      {recipes?.map(row => <div className="flow" key={row.id}>
        <RecipePicker recipe={row} busy={actions.busy} onPick={onPick} />
        <div className="actions">
          <button type="button" className="secondary" disabled={actions.busy} onClick={() => setEditing(row)}>{t.journal.edit}</button>
          <button type="button" className="danger-button" disabled={actions.busy} onClick={() => remove(row)}>{t.journal.remove}</button>
        </div>
      </div>)}
    </>}
  </div>;
}
