import type { InterfaceCopy } from "./copy/english";

type WarningCode = "portion_out_of_range" | "item_over_2000" | "day_over_5000";
export type MealWarning = {
  code: WarningCode;
  item_index: number | null;
  value: number;
  minimum?: number | null;
  maximum?: number | null;
};

export type MealItemDisplay = { name: string; amount?: number; unit?: string };

// nnkienn: đọc tín hiệu 409 nghiệp vụ từ handler FastAPI, giữ nguyên các số máy chủ trả
export function mealWarnings(failure: unknown): MealWarning[] {
  if (!failure || typeof failure !== "object" || !("status" in failure) || failure.status !== 409 ||
    !("body" in failure)) return [];
  const body = failure.body;
  if (!body || typeof body !== "object" || !("code" in body) || body.code !== "meal_confirmation_required" ||
    !("warnings" in body) || !Array.isArray(body.warnings)) return [];
  return body.warnings.flatMap((warning: unknown) => {
    if (!warning || typeof warning !== "object") return [];
    const { code, item_index, value, minimum, maximum } = warning as Partial<MealWarning>;
    if ((code !== "portion_out_of_range" && code !== "item_over_2000" && code !== "day_over_5000") ||
      typeof value !== "number" || !Number.isFinite(value) ||
      (code === "day_over_5000" ? item_index !== null : typeof item_index !== "number" || !Number.isInteger(item_index) || item_index < 0)) {
      return [];
    }
    return [{ code, item_index: item_index ?? null, value,
      minimum: typeof minimum === "number" && Number.isFinite(minimum) ? minimum : null,
      maximum: typeof maximum === "number" && Number.isFinite(maximum) ? maximum : null }];
  });
}

// nnkienn: ghép đúng món, đơn vị và ngưỡng từ phản hồi xác nhận
export function mealWarningText(warnings: readonly MealWarning[], items: readonly MealItemDisplay[],
  t: InterfaceCopy, locale: string, simple = false) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const copy = t.nutrition.warnings;
  return warnings.map(warning => {
    const item = warning.item_index === null ? undefined : items[warning.item_index];
    const name = item?.name || copy.item.replace("{index}", n.format((warning.item_index ?? 0) + 1));
    const amount = item?.amount != null && item.unit ? ` (${n.format(item.amount)} ${item.unit})` : "";
    const lower = warning.minimum != null && warning.value < warning.minimum;
    const template = warning.code === "portion_out_of_range"
      ? (lower ? copy.portionLow : copy.portionHigh)
      : warning.code === "day_over_5000" ? (simple ? copy.simpleDay : copy.day)
        : (simple ? copy.simpleItem : copy.energy);
    const limit = lower ? warning.minimum : warning.maximum;
    return template.replace("{name}", name + amount)
      .replace("{value}", n.format(warning.value))
      .replace("{limit}", limit == null ? "" : n.format(limit));
  }).join("\n");
}

// nnkienn: thử lại cùng thao tác sau khi đồng ý, hỏi lại nếu cảnh báo đã thay đổi
export async function writeMeal<T>(write: (confirm?: true) => Promise<T>,
  ask: (warnings: MealWarning[]) => Promise<boolean>, accepted?: Set<string>): Promise<T | undefined> {
  try {
    return await write();
  } catch (failure) {
    const warnings = mealWarnings(failure);
    if (!warnings.length) throw failure;
    const keys = warnings.map(warning => JSON.stringify(warning));
    if (!keys.every(key => accepted?.has(key)) && !await ask(warnings)) return;
    const result = await write(true);
    keys.forEach(key => accepted?.add(key));
    return result;
  }
}
