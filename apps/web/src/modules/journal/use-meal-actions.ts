import { useRef, useState } from "react";
import { apiData, mealWarningText, writeMeal, type MealItemDisplay, type components, type paths } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { notifyNotificationsChanged } from "@/modules/notifications/services/browser-push";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";

type DraftInput = paths["/meals/drafts"]["post"]["requestBody"]["content"]["application/json"];
export type MealType = NonNullable<components["schemas"]["Meal"]["meal_type"]>;
export type MealDraftItem = Extract<DraftInput["items"][number], { source: "catalog" }>;
export const mealTypes: readonly MealType[] = ["breakfast", "lunch", "dinner", "snack"];

// nnkienn: gửi món và khẩu phần đã chọn, giữ đơn vị do backend nhận dạng
export function mealDraftItem(fields: FormData, item?: components["schemas"]["MealSuggestion"], index = 0): MealDraftItem {
  return {
    source: "catalog",
    food_id: String(fields.getAll("food")[index]),
    amount: Number(fields.getAll("amount")[index]),
    quantity: item?.quantity ?? undefined,
    unit: item?.unit ?? undefined,
  };
}

// nnkienn: dùng chung hợp đồng và trạng thái ghi bữa cho hai chế độ
export function useMealActions(simple = false) {
  const { t, locale } = useFitCopy();
  const { requestConfirmation, confirmation } = useConfirmation();
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: khóa thao tác trong lúc chờ máy chủ và giữ lỗi để thử lại
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(errorText(failure, t.error, t.offline)); }
    finally { writing.current = false; setBusy(false); }
  }

  // nnkienn: hiển thị cảnh báo ghi bữa với hai lựa chọn và giữ đúng payload khi gửi lại
  function write<T>(action: (confirm?: true) => Promise<T>, items: readonly MealItemDisplay[], accepted?: Set<string>) {
    const copy = t.nutrition.warnings;
    return writeMeal(action, warnings => requestConfirmation(copy.title, copy.save, false, {
      description: mealWarningText(warnings, items, t, locale, simple), cancelLabel: copy.edit,
    }), accepted);
  }

  // nnkienn: giữ nguyên câu nhập để backend nhận dạng và quyết định có tự lưu
  async function log(body: components["schemas"]["MealTextInput"]) {
    const saved = apiData(await browserApi.POST("/meals/log", { body }));
    notifyNotificationsChanged();
    return saved;
  }

  // nnkienn: tạo bản nháp tính sẵn sau khi người dùng chọn món
  async function createDraft(body: DraftInput) {
    return apiData(await browserApi.POST("/meals/drafts", { body }));
  }

  // nnkienn: xác nhận trên cùng mã bản nháp để có thể gửi lại
  async function confirm(meal_id: string, confirm_unusual?: true) {
    const saved = apiData(await browserApi.PUT("/meals/{meal_id}/confirmation", { params: { path: { meal_id }, query: { confirm_unusual } } }));
    notifyNotificationsChanged();
    return saved;
  }

  // nnkienn: hủy hoặc hoàn tác bằng mã bữa do API trả
  async function remove(meal_id: string) {
    const removed = apiData(await browserApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id } } }));
    notifyNotificationsChanged();
    return removed;
  }

  return { busy, error, setError, run, write, confirmation, requestConfirmation, log, createDraft, confirm, remove };
}
