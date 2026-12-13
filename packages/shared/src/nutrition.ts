import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import type { MealItemDisplay } from "./meal-confirmation";
import { formatPlanDate } from "./plan-edits";

export type Dish = components["schemas"]["Dish"];
export type DishServing = components["schemas"]["DishServing"];
export type DishItem = components["schemas"]["DishItemInput"];
export type DraftItem = components["schemas"]["DraftInput"]["items"][number];
export type MealSuggestion = components["schemas"]["MealSuggestion"];
export type PhotoReference = Pick<components["schemas"]["PhotoQuoteInput"], "photo_item_id" | "photo_review_id">;

// nnkienn: giữ khẩu phần người dùng chọn theo đúng đơn vị của kho
export function dishItem(dish_id: string, part: DishServing, quantity: number, options?: string[]): DishItem {
  return { source: "dish", dish_id, size: part.size, unit: part.unit, quantity, options };
}

type Selection = { item: DraftItem; display: MealItemDisplay };
type FoodChoice = {
  suggestion: MealSuggestion; id: string; amount: string; dish?: Dish; portion?: DishServing;
  picked?: Selection; skipped?: boolean;
};

// nnkienn: giữ món và nhãn cảnh báo cùng nhau khi ghép các lựa chọn vào một bữa
export function recognizedItem(choice: FoodChoice, gram: string): Selection | undefined {
  const { suggestion, dish, portion, id, picked } = choice;
  if (picked) return picked;
  const amount = Number(choice.amount.replace(",", "."));
  const photo = suggestion.photo?.selection;
  if (suggestion.photo && suggestion.dish_id) {
    if (!photo || amount !== photo.quantity) return;
    return { item: { ...photo, source: "dish" },
      display: { name: suggestion.name, amount: suggestion.amount_g ?? undefined, unit: gram } };
  }
  const dishId = dish?.id ?? suggestion.dish_id;
  if (!(amount > 0 && amount <= (dishId ? 100 : 3000))) return;
  if (dishId) {
    if (!portion) return;
    return { item: dishItem(dishId, portion, amount),
      display: { name: dish?.name_vi ?? suggestion.name, amount, unit: portion.unit } };
  }
  if (!id) return;
  const name = suggestion.candidates?.find(candidate => candidate.id === id)?.label.name ?? suggestion.name;
  return { item: { source: "catalog", food_id: id, amount, quantity: suggestion.quantity, unit: suggestion.unit },
    display: { name, amount, unit: gram } };
}

// nnkienn: chỉ định dạng khoảng calo đã được backend tính
export function photoRange(item: MealSuggestion, t: InterfaceCopy, locale: Locale) {
  const range = item.photo?.range;
  if (!range) return;
  const n = new Intl.NumberFormat(locale);
  const { min_kcal: low, max_kcal: high } = range;
  const value = low === high ? n.format(low) : `${n.format(low)}–${n.format(high)}`;
  return t.nutrition.photo.range.replace("{range}", `${value} ${t.plan.calorieUnit}`);
}

// nnkienn: hiển thị các chất đã có số liệu, giữ cả giá trị 0 g
function macroLabels(item: components["schemas"]["MealItem"], t: InterfaceCopy, n: Intl.NumberFormat) {
  const macros = [[t.plan.protein, item.macros?.protein_g], [t.plan.carbs, item.macros?.carb_g],
    [t.plan.fat, item.macros?.fat_g]] as const;
  return macros.flatMap(([label, value]) => value == null ? [] : [`${label} ${n.format(value)} ${t.plan.gram}`]);
}

// nnkienn: hiển thị dinh dưỡng ước tính của từng khẩu phần do kho trả
export function servingText(part: DishServing, t: InterfaceCopy, locale: string) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { item, unit, size } = part;
  return [`${unit} ${t.nutrition.sizes[size]} · ${n.format(item.amount)} ${t.plan.gram}`,
    `${n.format(item.calories)} ${t.plan.calorieUnit}`,
    ...macroLabels(item, t, n)].join(" · ");
}

// nnkienn: dịch nhãn tổng kết và giữ nguyên quyết định từ backend
export function weeklyNutrition(summary: components["schemas"]["WeeklySummary"], t: InterfaceCopy, locale: string) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { nutrition, trend_kg, calorie_review, report } = summary;
  const copy = t.nutrition;
  const value = (amount: number | null | undefined, unit: string) =>
    amount == null ? t.journal.noValue : `${n.format(amount)} ${unit}`;
  const decision = calorie_review?.decision;
  return [
    [t.journal.workouts, n.format(report.current.totals.completed_workouts)],
    [copy.inTarget, nutrition ? n.format(nutrition.days_in_target) : t.journal.noValue],
    [copy.netEnergy, value(nutrition?.net_calories, t.plan.calorieUnit)],
    [copy.trend, value(trend_kg, t.journal.kg)],
    [copy.adjustment, decision ? `${copy.decisions[decision.action]} · ${value(decision.new_calories, t.plan.calorieUnit)}` : t.journal.noValue],
  ] as const;
}

// nnkienn: hiển thị ngày chưa ghi và trạng thái mục tiêu theo phân loại từ API
export function nutritionDayLabel(day: components["schemas"]["NutritionDay"], t: InterfaceCopy, locale: Locale) {
  return `${formatPlanDate(day.day, locale)} · ${t.nutrition[day.status]}`;
}

// nnkienn: dùng nguồn và khoảng calo theo khẩu phần đã được máy chủ tính
export function mealItemNutrition(item: components["schemas"]["MealItem"], t: InterfaceCopy, locale: Locale,
  simple = false) {
  const copy = t.nutrition;
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { food, estimate_error: error } = item;
  const sources = { dish_catalog: copy.catalogSource, usda: copy.usdaSource, barcode: copy.packageSource,
    ai_estimate: copy.aiSource,
    manual: copy.manualSource };
  // ponytail: bữa cũ lưu trước khi có nhãn nguồn thì hiện như nhập tay
  const source: string = sources[food.nutrition_source ?? "manual"];

  const value = error?.min_kcal != null && error.max_kcal != null && error.min_kcal !== error.max_kcal
    ? `${n.format(error.min_kcal)}–${n.format(error.max_kcal)}` : n.format(item.calories);
  return { source, energy: `${value} ${t.plan.calorieUnit}`,
    macros: simple ? "" : macroLabels(item, t, n).join(" · ") };
}

// nnkienn: chuyển phản hồi tra món sang mã và lượng mà API ghi bữa nhận
export function quotedMealItem(quote: components["schemas"]["NutritionQuote"], amount: number): DraftItem | undefined {
  if (!quote.item || !(amount > 0 && amount <= 3000)) return;
  if (quote.photo_estimate_id) return { source: "photo_estimate", estimate_id: quote.photo_estimate_id, amount };
  const { food, estimate_id } = quote.item;
  if (estimate_id) return { source: "ai_estimate", estimate_id, amount };
  if (food.barcode) return { source: "barcode", barcode: food.barcode, unit: food.unit, amount };
}
