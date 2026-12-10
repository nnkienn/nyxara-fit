import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import { formatPlanDate } from "./plan-edits";

type TodayBrief = components["schemas"]["TodayBrief"];

// nnkienn: đổi tóm tắt backend đã tính thành câu chữ ngắn dùng chung cho web và app
export function todayBriefText(t: InterfaceCopy, brief: TodayBrief, locale: Locale) {
  const number = new Intl.NumberFormat(locale);
  const trend = brief.weight.trend_kg;
  return {
    greeting: t.dashboard.greetings[brief.part_of_day],
    basis: [
      t.profileForm.goals[brief.goal],
      t.profileForm.settings[brief.setting],
      ...brief.painful_joints.map(joint =>
        t.dashboard.basisJoint.replace("{joint}", t.profileForm.joints[joint].toLocaleLowerCase(locale))),
    ],
    streak: brief.streak_weeks > 0
      ? t.dashboard.streak.replace("{count}", number.format(brief.streak_weeks)) : undefined,
    next: brief.next_day ? t.dashboard.nextSession.replace("{day}", formatPlanDate(brief.next_day, locale)) : undefined,
    trend: trend == null ? undefined : t.dashboard.weightTrend.replace("{amount}",
      new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(trend)),
  };
}
