import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export { default } from "@/modules/admin/pages/privacy-page";

// nnkienn: tiêu đề trang quản trị quyền riêng tư theo ngôn ngữ và chặn lập chỉ mục
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.admin.privacy.title, robots: { index: false } };
}
