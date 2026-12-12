import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";
import { TrainingSetup } from "@/modules/health/components/training-setup";
import { WorkoutPage } from "@/modules/workout/pages/workout-page";

// nnkienn: áp dụng sàng lọc cả khi mở thẳng lịch tuần
export default function WorkoutRoute() {
  return <TrainingSetup><WorkoutPage /></TrainingSetup>;
}

// nnkienn: tiêu đề màn riêng khớp ngôn ngữ và giữ noindex
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.workout.title, robots: { index: false } };
}
