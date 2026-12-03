import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { interfaceCopy, theme, type Locale } from "@nyxara-fit/shared";
import { RegisterWorker } from "@/components/pwa/register-worker";
import "@/app/globals.css";

// nnkienn: chia sẻ nhận diện và mô tả mặc định cho cả hai ngôn ngữ
export function siteMetadata(locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  return {
    title: { default: t.brand, template: "%s | " + t.brand },
    description: t.tagline,
    icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  };
}

export const siteViewport: Viewport = { themeColor: theme.primary };

const colors = Object.fromEntries(Object.entries(theme).map(([key, value]) => [`--fit-${key}`, typeof value === "number" ? `${value}px` : value]));

// nnkienn: dùng màu và chữ chung ở gốc ứng dụng web
export function Document({ children, locale }: { children: ReactNode; locale: Locale }) {
  return <html lang={locale} style={colors as CSSProperties}>
    <body>{children}<RegisterWorker /></body>
  </html>;
}
