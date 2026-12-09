// nnkienn: chỉ chấp nhận một giá trị chuỗi thật sự có nội dung
export function parseStringParam(value: unknown): string | undefined;
export function parseStringParam<T extends string>(value: unknown, allowed: readonly T[]): T | undefined;
export function parseStringParam(value: unknown, allowed?: readonly string[]): string | undefined {
  if (typeof value !== "string" || !value.trim()) return;
  return allowed ? allowed.find(option => option === value) : value;
}
