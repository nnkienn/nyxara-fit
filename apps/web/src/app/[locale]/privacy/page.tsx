import { type LocaleParams, routeLocale } from "@/i18n/routing";
import { LegalDocument, legalMetadata } from "./legal-document";

export const dynamic = "force-dynamic";

// nnkienn: metadata trang privacy theo ngôn ngữ
export async function generateMetadata(props: LocaleParams) {
  return legalMetadata("privacy", await routeLocale(props));
}

// nnkienn: đọc trang privacy không cần phiên
export default async function PrivacyPage(props: LocaleParams) {
  return <LegalDocument page="privacy" locale={await routeLocale(props)} />;
}
