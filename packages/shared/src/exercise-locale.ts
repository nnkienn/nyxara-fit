import type { Locale } from "./copy/english";

type LocalizedName = { name_vi?: string | null; name_en?: string | null };
type LocalizedGuide = {
  name_vi: string;
  name_en?: string | null;
  steps: readonly string[];
  steps_en?: readonly string[];
  common_mistake: string;
  common_mistake_en?: string | null;
};
type LocalizedExplanation = { explanation: string; explanation_en?: string | null };

// nnkienn: chọn tên bài tập theo ngôn ngữ trực tiếp từ dữ liệu backend trả về
export function exerciseName(
  locale: Locale,
  item: LocalizedName | string | null | undefined,
  fallbackVi?: string,
): string {
  if (item && typeof item === "object") {
    return (locale === "en" && item.name_en) ? item.name_en : (item.name_vi ?? fallbackVi ?? "");
  }
  return fallbackVi ?? "";
}

// nnkienn: chọn hướng dẫn và lỗi thường gặp theo ngôn ngữ từ bản ghi backend
export function exerciseGuideCopy(locale: Locale, guide: LocalizedGuide) {
  if (locale === "en") {
    return {
      name: guide.name_en || guide.name_vi,
      steps: guide.steps_en?.length ? guide.steps_en : guide.steps,
      common_mistake: guide.common_mistake_en || guide.common_mistake,
    };
  }
  return { name: guide.name_vi, steps: guide.steps, common_mistake: guide.common_mistake };
}

// nnkienn: chọn câu giải thích chọn bài theo ngôn ngữ từ dữ liệu backend
export function exerciseExplanation(locale: Locale, item: LocalizedExplanation): string {
  return (locale === "en" && item.explanation_en) ? item.explanation_en : item.explanation;
}
