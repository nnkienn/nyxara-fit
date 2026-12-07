import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { Document, siteMetadata, siteViewport } from "@/components/layout/document";
import { type LocaleParams, routeLocale, routing } from "@/i18n/routing";
import { MealCaptureProvider } from "@/modules/journal/meal-capture";

export const viewport = siteViewport;

// nnkienn: dựng cả hai ngôn ngữ theo cùng một cây route
export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

// nnkienn: metadata dùng locale của URL
export async function generateMetadata(props: LocaleParams) {
  return siteMetadata(await routeLocale(props));
}

// nnkienn: html và các màn hình phía trình duyệt cùng dùng locale đã xác thực
export default async function LocalizedLayout({ children, params }: LocaleParams & { children: ReactNode }) {
  const locale = await routeLocale({ params });
  setRequestLocale(locale);
  return <Document locale={locale}>
    <NextIntlClientProvider locale={locale} messages={null}><MealCaptureProvider>{children}</MealCaptureProvider></NextIntlClientProvider>
  </Document>;
}
