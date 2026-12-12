import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import { formatPlanDate } from "./plan-edits";

type TodayBrief = components["schemas"]["TodayBrief"];

// nnkienn: đổi tóm tắt backend đã tính thành câu chữ ngắn dùng chung cho web và app (Hôm nay gọn: chào, chuỗi tuần, buổi kế)
export function todayBriefText(t: InterfaceCopy, brief: TodayBrief, locale: Locale) {
  const number = new Intl.NumberFormat(locale);
  return {
    greeting: t.dashboard.greetings[brief.part_of_day],
    streak: brief.streak_weeks > 0
      ? t.dashboard.streak.replace("{count}", number.format(brief.streak_weeks)) : undefined,
    next: brief.next_day ? t.dashboard.nextSession.replace("{day}", formatPlanDate(brief.next_day, locale)) : undefined,
  };
}
