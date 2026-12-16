import { FaqPageContent, faqMetadata } from "@/modules/public-docs/pages/faq-page";
import { type LocaleParams, routeLocale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

// nnkienn: metadata trang FAQ theo ngôn ngữ
export async function generateMetadata(props: LocaleParams) {
  return faqMetadata(await routeLocale(props));
}

// nnkienn: đọc trang FAQ công khai không cần đăng nhập
export default async function FaqPage(props: LocaleParams) {
  return <FaqPageContent locale={await routeLocale(props)} />;
}
