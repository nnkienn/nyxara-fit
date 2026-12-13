import { type LocaleParams, routeLocale } from "@/i18n/routing";
import { LegalDocument, legalMetadata } from "../privacy/legal-document";

export const dynamic = "force-dynamic";

// nnkienn: metadata trang terms theo ngôn ngữ
export async function generateMetadata(props: LocaleParams) {
  return legalMetadata("terms", await routeLocale(props));
}

// nnkienn: đọc trang terms không cần phiên
export default async function TermsPage(props: LocaleParams) {
  return <LegalDocument page="terms" locale={await routeLocale(props)} />;
}
