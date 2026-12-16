export type FaqCategoryKey = "start" | "training" | "privacy" | "family" | "app";

export type FaqItem = {
  readonly id: string;
  readonly category: string;
  readonly question: string;
  readonly answer: string;
  readonly linkLabel: string;
  readonly linkPage: string;
};

// nnkienn: chuẩn hóa chữ không dấu tiếng Việt để gõ "xoa tai khoan" vẫn khớp "xóa tài khoản"
export function normalizeQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

// nnkienn: lọc danh sách câu hỏi theo nhóm chủ đề và từ khóa tìm kiếm
export function filterFaqItems<T extends FaqItem>(
  items: readonly T[],
  category: "all" | FaqCategoryKey,
  query: string,
): T[] {
  const normalized = normalizeQuery(query);
  const tokens = normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  return items.filter(item => {
    if (category !== "all" && item.category !== category) return false;
    if (!tokens.length) return true;
    const haystack = normalizeQuery(`${item.question} ${item.answer}`);
    return tokens.every(token => haystack.includes(token));
  });
}
