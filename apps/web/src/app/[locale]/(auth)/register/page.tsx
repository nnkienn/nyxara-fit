import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";
import { EntryPage } from "@/modules/auth/pages/entry-page";

// nnkienn: tiêu đề trang xác thực theo ngôn ngữ hiện hành
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.register, robots: { index: false } };
}

// nnkienn: dùng chung màn xác thực cho cả hai ngôn ngữ
export default async function Page(props: LocaleParams) {
  return <EntryPage locale={await routeLocale(props)} mode="register" />;
}
