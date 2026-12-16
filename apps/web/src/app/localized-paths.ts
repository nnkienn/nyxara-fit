import type { Locale } from "@nyxara-fit/shared";
import { publicSiteUrl } from "./site-url";

export const guidePathnames = { vi: "/huong-dan-bat-dau", en: "/getting-started" } as const;
export const faqPathnames = { vi: "/cau-hoi-thuong-gap", en: "/faq" } as const;

export const localizedPaths = {
  home: { vi: "/", en: "/en" },
  guide: { vi: guidePathnames.vi, en: `/en${guidePathnames.en}` },
  faq: { vi: faqPathnames.vi, en: `/en${faqPathnames.en}` },
  privacy: { vi: "/privacy", en: "/en/privacy" },
  terms: { vi: "/terms", en: "/en/terms" },
  login: { vi: "/login", en: "/en/login" },
  forgot: { vi: "/forgot-password", en: "/en/forgot-password" },
  managed: { vi: "/managed-login", en: "/en/managed-login" },
  register: { vi: "/register", en: "/en/register" },
  deleteAccount: { vi: "/delete-account", en: "/en/delete-account" },
  deletionStatus: { vi: "/deletion-status", en: "/en/deletion-status" },
} as const;

export type PublicDocPage = "privacy" | "terms" | "guide" | "faq";

// nnkienn: canonical và hreflang đối ứng cho các URL công khai
export function localizedAlternates(page: "home" | PublicDocPage, locale: Locale) {
  const origin = publicSiteUrl();
  if (!origin) return undefined;
  const { vi, en } = localizedPaths[page];
  // Next dùng URL object làm base cho pathname hiện tại, nên trả về URL tuyệt đối dạng chuỗi.
  const languages = { vi: new URL(vi, origin).href, en: new URL(en, origin).href };
  return { canonical: languages[locale], languages: { ...languages, "x-default": languages.vi } };
}
