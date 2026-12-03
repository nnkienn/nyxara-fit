import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export { default } from "@/modules/home/pages/home-page";

// nnkienn: tiêu đề màn riêng khớp ngôn ngữ và giữ noindex
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.home, robots: { index: false } };
}
