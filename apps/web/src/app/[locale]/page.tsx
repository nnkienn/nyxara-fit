import LandingPage from "@/modules/landing/pages/landing-page";
import { landingMetadata } from "@/modules/landing/landing-metadata";
import { type LocaleParams,routeLocale } from "@/i18n/routing";

// nnkienn: SEO của landing đi theo ngôn ngữ trong URL
export async function generateMetadata(props: LocaleParams) {
  return landingMetadata(await routeLocale(props));
}

// nnkienn: cả hai ngôn ngữ dùng chung landing page
export default async function HomePage(props: LocaleParams) {
  return <LandingPage locale={await routeLocale(props)} />;
}
