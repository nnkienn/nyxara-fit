import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

// nnkienn: dùng locale theo URL cho server và provider phía trình duyệt
export default getRequestConfig(async ({ requestLocale }) => {
  const locale = await requestLocale;
  return { locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale };
});
