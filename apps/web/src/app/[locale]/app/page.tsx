import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams,routeLocale } from "@/i18n/routing";

import FitPage from "@/modules/today/pages/home-page";

// nnkienn: mở lộ trình từ trang chính của ứng dụng
export default function AppPage() {
  return <FitPage />;
}

// nnkienn: tiêu đề màn riêng khớp ngôn ngữ và giữ noindex
export async function generateMetadata(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.home, robots: { index: false } };
}
