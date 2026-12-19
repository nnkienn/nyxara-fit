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

// nnkienn: nhận biết lỗi hết lượt AI từ mã hợp đồng backend, dùng chung web và mobile
export function quotaExceeded(failure: unknown): boolean {
  if (!(failure instanceof FitApiError) || failure.status !== 429 || !failure.body || typeof failure.body !== "object") {
    return false;
  }
  return "code" in failure.body && failure.body.code === "ai_quota_exceeded";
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

// nnkienn: nhận tiến trình thật, lời đã kiểm và giữ cùng mã thao tác nếu stream bị ngắt
export async function sendCoachMessage(
  api: ReturnType<typeof createFitApi>,
  body: components["schemas"]["CoachMessageInput"],
  onText: (text: string) => void,
  onProgress?: (step: string) => void,
): Promise<components["schemas"]["CoachAnswer"]> {
  type Answer = components["schemas"]["CoachAnswer"];
  const result = await api.POST("/coach/messages", {
    body, headers: { Accept: "application/x-ndjson" }, parseAs: "stream",
  });
  const stream = apiData(result);
  if (!result.response.headers.get("content-type")?.includes("application/x-ndjson")) {
    return await result.response.json() as Answer;
  }
  const reader = stream?.getReader();
  if (reader) {
    let buffer = "";
    let message = "";
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as
            { type: "progress"; step?: string } | { type: "text"; text: string } | { type: "answer"; answer: Answer };
          if (event.type === "progress" && event.step) {
            onProgress?.(event.step);
          } else if (event.type === "text") {
            message += event.text;
            onText(message);
          } else if (event.type === "answer") {
            return event.answer;
          }
        }
      }
    } catch {
      // Đọc lại kết quả cùng mã nếu kết nối đóng giữa câu.
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  const answer = apiData(await api.POST("/coach/messages", { body }));
  if (!answer || typeof answer !== "object") throw new FitApiError(502);
  return answer;
}

// nnkienn: web và Expo chỉ gửi câu hỏi với đánh giá chưa hữu ích có chọn chia sẻ
export async function sendCoachFeedback(
  api: ReturnType<typeof createFitApi>, callId: string,
  feedback: components["schemas"]["CoachFeedback"]["feedback"], question?: string,
) {
  const share = feedback === "down" && question !== undefined;
  apiData(await api.POST("/coach/messages/{call_id}/feedback", {
    params: { path: { call_id: callId } },
    body: { feedback, share_question: share, question: share ? question : undefined },
  }));
  return { feedback, share_question: share };
}
