import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";
import ManagedLogin from "@/modules/family/pages/managed-login";

// nnkienn: tiêu đề trang xác thực theo ngôn ngữ hiện hành
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.security.managedLogin, robots: { index: false } };
}

// nnkienn: dùng chung màn xác thực cho cả hai ngôn ngữ
export default async function Page(props: LocaleParams) {
  return <ManagedLogin locale={await routeLocale(props)} />;
}
