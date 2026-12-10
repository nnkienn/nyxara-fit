import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import { formatPlanDate } from "./plan-edits";

export type Dish = components["schemas"]["Dish"];
export type DishServing = components["schemas"]["DishServing"];
export type DishItem = components["schemas"]["DishItemInput"];
export type DraftItem = components["schemas"]["DraftInput"]["items"][number];
export type MealSuggestion = components["schemas"]["MealSuggestion"];

// nnkienn: giữ khẩu phần người dùng chọn theo đúng đơn vị của kho
export function dishItem(dish_id: string, part: DishServing, quantity: number, options?: string[]): DishItem {
  return { source: "dish", dish_id, size: part.size, unit: part.unit, quantity, options };
}

// nnkienn: tách phần ghi món Việt và ghi nguyên liệu theo hợp đồng API
export function recognizedItem(suggestion: MealSuggestion, foodId: string, amount: number): DraftItem {
  if (suggestion.dish_id) {
    return { source: "dish", dish_id: suggestion.dish_id, size: suggestion.size ?? "medium", unit: "g", quantity: amount };
  }
  return { source: "catalog", food_id: foodId, amount, quantity: suggestion.quantity, unit: suggestion.unit };
}

// nnkienn: hiển thị dinh dưỡng ước tính của từng khẩu phần do kho trả
export function servingText(part: DishServing, t: InterfaceCopy, locale: string) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { item, unit, size } = part;
  const macros = [[t.plan.protein, item.macros?.protein_g], [t.plan.carbs, item.macros?.carb_g],
    [t.plan.fat, item.macros?.fat_g]] as const;
  return [`${unit} ${t.nutrition.sizes[size]} · ${n.format(item.amount)} ${t.plan.gram}`,
    `${n.format(item.calories)} ${t.plan.calorieUnit}`,
    ...macros.flatMap(([label, value]) => value == null ? [] : [`${label} ${n.format(value)} ${t.plan.gram}`])].join(" · ");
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
    ai_estimate: error && !simple ? copy.aiSourceError.replace("{percent}", n.format(error.percent)) : copy.aiSource,
    manual: copy.manualSource };
  // ponytail: bữa cũ lưu trước khi có nhãn nguồn thì hiện như nhập tay
  const source: string = sources[food.nutrition_source ?? "manual"];

  const value = error?.low_confidence && error.min_kcal != null && error.max_kcal != null
    ? `${n.format(error.min_kcal)}–${n.format(error.max_kcal)}` : n.format(item.calories);
  return { source, energy: `${value} ${t.plan.calorieUnit}` };
}

// nnkienn: chuyển phản hồi tra món sang mã và lượng mà API ghi bữa nhận
export function quotedMealItem(quote: components["schemas"]["NutritionQuote"], amount: number): DraftItem | undefined {
  if (!quote.item || !(amount > 0 && amount <= 3000)) return;
  const { food, estimate_id } = quote.item;
  if (estimate_id) return { source: "ai_estimate", estimate_id, amount };
  if (food.barcode) return { source: "barcode", barcode: food.barcode, unit: food.unit, amount };
}
