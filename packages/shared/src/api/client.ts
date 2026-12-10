import createClient from "openapi-fetch";
import type { components, paths } from "./generated";

type WaterDay = components["schemas"]["WaterDay"];

// nnkienn: cùng hợp đồng API dùng cho cookie web và token native
export function createFitApi(baseUrl: string, transport?: (request: Request) => Promise<Response>) {
  return createClient<paths>({ baseUrl, fetch: transport });
}

// nnkienn: giữ status, thông báo nghiệp vụ và trường lỗi khi API trả lỗi
export class FitApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly fields: readonly (string | number)[];

  // nnkienn: giữ trường lỗi bên cạnh status để cả trình duyệt và Node có thể đọc
  constructor(status: number, message?: string, fields: readonly (string | number)[] = [], body?: unknown) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.body = body;
    this.name = "FitApiError";
  }
}

// nnkienn: xử lý thống nhất phản hồi OpenAPI và phản hồi 204
export function apiData<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (!result.response.ok) {
    const error = result.error;
    const detail = error && typeof error === "object" && "detail" in error ? error.detail : undefined;
    const fields = new Set<string | number>();
    if (Array.isArray(detail)) {
      for (const item of detail) {
        const field: unknown = Array.isArray(item?.loc) ? item.loc.at(-1) : undefined;
        if (typeof field === "string" || typeof field === "number") fields.add(field);
      }
    }
    throw new FitApiError(result.response.status, typeof detail === "string" ? detail : undefined, [...fields], error);
  }
  return result.data as T;
}

// nnkienn: kiểm tra hợp đồng tiến độ nước trước khi Tổng quan sử dụng phản hồi
export function waterProgressData(result: { data?: WaterDay; error?: unknown; response: Response }, invalidMessage: string): WaterDay {
  const day = apiData(result);
  if (!Array.isArray(day?.glasses_ml) || !Number.isFinite(day.goal_ml) || day.goal_ml <= 0 ||
      !Number.isFinite(day.glass_ml) || day.glass_ml <= 0 || !Number.isFinite(day.remaining_ml)) {
    throw new FitApiError(502, invalidMessage);
  }
  return day;
}
