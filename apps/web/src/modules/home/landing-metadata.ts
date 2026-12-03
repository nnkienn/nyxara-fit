import type { Metadata } from "next";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates } from "@/app/localized-paths";

// nnkienn: URL và nội dung chia sẻ theo ngôn ngữ hiện tại
export function landingMetadata(locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  const alternates = localizedAlternates("home", locale);
  const url = alternates?.canonical;
  const title = t.entry.seoTitle;
  const description = t.entry.seoDescription;
  const images = url ? [{ url: new URL("/images/nyxara-fit-meal-prep.webp", url), width: 1440, height: 1080, alt: t.entry.nutrition.photo }] : undefined;
  return {
    title: { absolute: title },
    description,
    alternates,
    robots: { index: Boolean(url), follow: Boolean(url) },
    openGraph: { title, description, url, siteName: t.brand, type: "website", locale: locale === "vi" ? "vi_VN" : "en_US", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
