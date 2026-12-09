import { useRef, useState } from "react";
import { apiData, type components, type paths } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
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
export function useMealActions() {
  const { t } = useFitCopy();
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

  // nnkienn: giữ nguyên câu nhập để backend nhận dạng và quyết định có tự lưu
  async function log(body: components["schemas"]["MealTextInput"]) {
    return apiData(await browserApi.POST("/meals/log", { body }));
  }

  // nnkienn: tạo bản nháp tính sẵn sau khi người dùng chọn món
  async function createDraft(body: DraftInput) {
    return apiData(await browserApi.POST("/meals/drafts", { body }));
  }

  // nnkienn: xác nhận trên cùng mã bản nháp để có thể gửi lại
  async function confirm(meal_id: string) {
    return apiData(await browserApi.PUT("/meals/{meal_id}/confirmation", { params: { path: { meal_id } } }));
  }

  // nnkienn: hủy hoặc hoàn tác bằng mã bữa do API trả
  async function remove(meal_id: string) {
    return apiData(await browserApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id } } }));
  }

  return { busy, error, setError, run, log, createDraft, confirm, remove };
}
