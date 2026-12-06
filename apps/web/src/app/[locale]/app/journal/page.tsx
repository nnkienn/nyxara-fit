import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export { JournalPage as default } from "@/modules/journal/pages/journal-page";

// nnkienn: giữ nhật ký cá nhân ngoài chỉ mục tìm kiếm
export async function generateMetadata(props: LocaleParams) {
  return { title: interfaceCopy(await routeLocale(props)).t.journal.title, robots: { index: false } };
}
