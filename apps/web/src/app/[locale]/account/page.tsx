import { Suspense } from "react";
import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams,routeLocale } from "@/i18n/routing";
import SettingsPage from "@/modules/settings/pages/settings-page";

// nnkienn: tiêu đề bản địa hóa cho trang tổng quan cài đặt
export async function generateMetadata(props: LocaleParams) {
  const { easy } = interfaceCopy(await routeLocale(props));
  return { title: easy.settings };
}

// nnkienn: mở cài đặt bằng URL và dùng lại luồng chỉnh hồ sơ hiện hành
export default function AccountPage() {
  return <Suspense><SettingsPage /></Suspense>;
}
