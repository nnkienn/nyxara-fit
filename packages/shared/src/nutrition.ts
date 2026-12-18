import type { components, paths } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import type { MealItemDisplay } from "./meal-confirmation";
import { formatPlanDate } from "./plan-edits";

export type TodayMeals = paths["/meals/today"]["get"]["responses"][200]["content"]["application/json"];
export type MealDay = TodayMeals | components["schemas"]["MealHistoryDay"];
export type Dish = components["schemas"]["Dish"];
export type DishServing = components["schemas"]["DishServing"];
export type DishItem = components["schemas"]["DishItemInput"];
export type DraftItem = components["schemas"]["DraftInput"]["items"][number];
export type MealSuggestion = components["schemas"]["MealSuggestion"];
export type PhotoReference = Pick<components["schemas"]["PhotoQuoteInput"], "photo_item_id" | "photo_review_id">;

// nnkienn: nhận dấu phẩy hoặc chấm và giữ nguyên độ chính xác khi gửi số cân
export function weightInput(value: string) {
  const kg = value.trim().replace(",", ".");
  if (/^\d{2,3}(?:\.\d{1,2})?$/.test(kg) && Number(kg) >= 30 && Number(kg) <= 250) return kg;
}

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
  const maxAmount = suggestion.max_quantity ?? (dishId ? 100 : 3000);
  if (!(amount > 0 && amount <= maxAmount)) return;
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

// nnkienn: web và Expo cùng trình bày các nhóm tiến độ và các lần cân có thật
export function progressView(report: components["schemas"]["ActivityReport"], t: InterfaceCopy, locale: Locale,
  summary?: components["schemas"]["WeeklySummary"]) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const copy = t.journal;
  const { totals } = report.current;
  const prior = report.previous.totals;
  const { completed_workouts, completed_sets, activity_minutes, nutrition, weight_change_kg } = totals;
  const weekly = summary?.nutrition;
  const decision = summary?.calorie_review?.decision;
  // nnkienn: phân biệt số liệu chưa ghi và giá trị bằng không
  const value = (amount: number | null | undefined, unit: string) =>
    amount == null ? copy.noValue : n.format(amount) + " " + unit;
  const movement = [
    completed_workouts && t.freeActivity.sessionLog.replace("{count}", n.format(completed_workouts)),
    completed_sets && t.freeActivity.setsLog.replace("{count}", n.format(completed_sets)),
    activity_minutes && t.freeActivity.minutes.replace("{count}", n.format(activity_minutes)) + " " + copy.otherActivity,
  ].filter(Boolean).join(" · ");
  const water = nutrition?.water_entries ? value(nutrition.water_ml, t.dashboard.milliliter) : undefined;
  const meals = nutrition?.confirmed_meals ? copy.loggedMeals.replace("{count}", n.format(nutrition.confirmed_meals)) : undefined;
  const food = [
    [report.period === "day" ? copy.intake : copy.averageCalories, value(totals.average_calories, t.plan.calorieUnit)],
    [t.dashboard.water, water ?? copy.noValue],
  ];
  if (prior.nutrition?.water_entries) food.push([t.dashboard.water + " · " + copy.comparison, value(prior.nutrition.water_ml, t.dashboard.milliliter)]);
  if (weekly?.days_logged) food.push([t.nutrition.inTarget, n.format(weekly.days_in_target) + "/" + n.format(weekly.days_logged)]);
  if (weekly?.net_calories != null) food.push([t.nutrition.netEnergy, value(weekly.net_calories, t.plan.calorieUnit)]);
  if (decision) food.push([t.nutrition.adjustment, t.nutrition.decisions[decision.action] + " · " + value(decision.new_calories, t.plan.calorieUnit)]);
  const readings = report.days.flatMap((point, index) => point.weight_kg == null ? [] : [{
    day: point.day, index, kg: point.weight_kg, label: formatPlanDate(point.day, locale), value: value(point.weight_kg, copy.kg),
  }]);
  const min = Math.min(...readings.map(item => item.kg));
  const max = Math.max(...readings.map(item => item.kg));
  const weights = readings.map(item => ({ ...item,
    x: 6 + 288 * item.index / Math.max(1, report.days.length - 1),
    y: max === min ? 40 : 72 - 64 * (item.kg - min) / (max - min),
  }));
  const change = weight_change_kg == null ? undefined : copy.sinceStart.replace("{amount}",
    new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(weight_change_kg) + " " + copy.kg);
  const weight = [[copy.latestWeight, value(totals.last_weight_kg, copy.kg)], [copy.comparison, value(prior.last_weight_kg, copy.kg)]];
  if (summary?.trend_kg != null) weight.push([t.nutrition.trend, value(summary.trend_kg, copy.kg)]);
  return {
    movement: movement || t.workout.noActivity, food, weight, weights, change,
    intake: [meals, water].filter(Boolean).join(" · ") || copy.noMeals,
    latest: totals.last_weight_kg == null ? copy.noWeight : [value(totals.last_weight_kg, copy.kg), change].filter(Boolean).join(" · "),
    empty: summary ? Boolean(summary.is_empty) : Boolean(report.is_empty),
  };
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

// nnkienn: chuyển phản hồi tra món sang mã và lượng dựa vào draft_source từ backend
export function quotedMealItem(quote: components["schemas"]["NutritionQuote"], amount: number): DraftItem | undefined {
  if (!quote.item || !(amount > 0 && amount <= 3000)) return;
  if (quote.draft_source === "photo_estimate" && quote.photo_estimate_id) {
    return { source: "photo_estimate", estimate_id: quote.photo_estimate_id, amount };
  }
  const { food, estimate_id } = quote.item;
  if (quote.draft_source === "ai_estimate" && estimate_id) {
    return { source: "ai_estimate", estimate_id, amount };
  }
  if (quote.draft_source === "barcode" && food.barcode) {
    return { source: "barcode", barcode: food.barcode, unit: food.unit, amount };
  }
}
