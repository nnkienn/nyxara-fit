import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";

export type MealWarning = components["schemas"]["MealWarning"];
type MealConfirmationBody = components["schemas"]["MealConfirmationResponse"];
export type MealItemDisplay = { name: string; amount?: number; unit?: string };

// nnkienn: đọc trực tiếp hợp đồng 409 MealConfirmationResponse đã khai báo trong OpenAPI
export function mealWarnings(failure: unknown): MealWarning[] {
  if (!failure || typeof failure !== "object" || !("status" in failure) || failure.status !== 409 ||
    !("body" in failure)) return [];
  const body = failure.body as Partial<MealConfirmationBody> | null;
  if (!body || body.code !== "meal_confirmation_required" || !Array.isArray(body.warnings)) return [];
  return body.warnings;
}

// nnkienn: ghép đúng món, đơn vị và chiều vượt ngưỡng (direction) do backend tính sẵn
export function mealWarningText(warnings: readonly MealWarning[], items: readonly MealItemDisplay[],
  t: InterfaceCopy, locale: string, simple = false) {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const copy = t.nutrition.warnings;
  return warnings.map(warning => {
    const item = warning.item_index === null ? undefined : items[warning.item_index];
    const name = item?.name || copy.item.replace("{index}", n.format((warning.item_index ?? 0) + 1));
    const amount = item?.amount != null && item.unit ? ` (${n.format(item.amount)} ${item.unit})` : "";
    const lower = warning.direction === "low";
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

// nnkienn: thử lại thao tác sau khi người dùng xác nhận cảnh báo từ backend
export async function writeMeal<T>(write: (confirm?: true) => Promise<T>,
  ask: (warnings: MealWarning[]) => Promise<boolean>): Promise<T | undefined> {
  try {
    return await write();
  } catch (failure) {
    const warnings = mealWarnings(failure);
    if (!warnings.length) throw failure;
    if (!await ask(warnings)) return;
    return await write(true);
  }
}
