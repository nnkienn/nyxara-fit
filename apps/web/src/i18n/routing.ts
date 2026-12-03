import { hasLocale } from "next-intl";
import { defineRouting } from "next-intl/routing";
import { notFound } from "next/navigation";

export const routing = defineRouting({
  locales: ["vi", "en"],
  defaultLocale: "vi",
  localePrefix: "as-needed",
});

export type LocaleParams = { params: Promise<{ locale: string }> };

// nnkienn: từ chối locale lạ trước khi render hoặc tạo metadata
export async function routeLocale({ params }: LocaleParams) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return locale;
}
