import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export { ReportsPage as default } from "@/modules/journal/pages/reports-page";

// nnkienn: giữ báo cáo sức khỏe ngoài chỉ mục tìm kiếm
export async function generateMetadata(props: LocaleParams) {
  return { title: interfaceCopy(await routeLocale(props)).t.journal.progress, robots: { index: false } };
}
