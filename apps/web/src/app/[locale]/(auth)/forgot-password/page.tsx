import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";
import ForgotPassword from "@/modules/auth/pages/forgot-password";

// nnkienn: tiêu đề trang xác thực theo ngôn ngữ hiện hành
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.security.forgotPassword, robots: { index: false } };
}

// nnkienn: dùng chung màn xác thực cho cả hai ngôn ngữ
export default async function Page(props: LocaleParams) {
  return <ForgotPassword locale={await routeLocale(props)} />;
}
