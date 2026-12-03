import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { standard as t, theme } from "@nyxara-fit/shared";
import { RegisterWorker } from "../src/pwa/register-worker";
import "./globals.css";

export const metadata: Metadata = {
  title: t.brand,
  description: t.tagline,
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};
export const viewport: Viewport = { themeColor: theme.primary };

const colors = Object.fromEntries(Object.entries(theme).map(([key, value]) => [`--fit-${key}`, typeof value === "number" ? `${value}px` : value]));

// nnkienn: dùng màu và chữ chung ở gốc ứng dụng web
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi" style={colors as CSSProperties}>
    <body>{children}<RegisterWorker /></body>
  </html>;
}
