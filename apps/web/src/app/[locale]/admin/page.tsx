import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export { default } from "@/modules/admin/pages/admin-page";

// nnkienn: tiêu đề màn riêng khớp ngôn ngữ và giữ noindex
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.admin.title, robots: { index: false } };
}
