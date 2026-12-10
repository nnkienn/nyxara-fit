import { GettingStarted,guideMetadata } from "@/modules/onboarding/pages/getting-started";
import { type LocaleParams,routeLocale } from "@/i18n/routing";

// nnkienn: metadata của hướng dẫn theo ngôn ngữ trong URL
export async function generateMetadata(props: LocaleParams) {
  return guideMetadata(await routeLocale(props));
}

// nnkienn: giữ đường dẫn hướng dẫn hiện có ở cả hai ngôn ngữ
export default async function GuidePage(props: LocaleParams) {
  return <GettingStarted locale={await routeLocale(props)} />;
}
