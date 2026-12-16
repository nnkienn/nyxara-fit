import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { appearanceKey, appearanceModes, appearanceTheme, defaultAppearance, interfaceCopy, type FitTheme, type Locale } from "@nyxara-fit/shared";
import { RegisterWorker } from "@/components/pwa/register-worker";
import "@/app/globals.css";
import "@/app/motion.css";

// nnkienn: chia sẻ nhận diện và mô tả mặc định cho cả hai ngôn ngữ
export function siteMetadata(locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  return {
    title: { default: t.brand, template: "%s | " + t.brand },
    description: t.tagline,
    icons: {
      icon: [
        { url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
        { url: "/favicon.ico?v=2", sizes: "48x48", type: "image/x-icon" },
      ],
      apple: { url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    },
  };
}

export const siteViewport: Viewport = { viewportFit: "cover" };

// nnkienn: đặt màu trước khi vẽ và theo hệ điều hành khi người dùng chọn tự động
function colorVariables(colors: FitTheme) {
  return Object.entries(colors).map(([key, value]) => `--fit-${key}:${typeof value === "number" ? `${value}px` : value};`).join("");
}

const darkVariables = colorVariables(appearanceTheme("dark"));
const appearanceCss = `:root{${colorVariables(appearanceTheme("light"))}color-scheme:light;}
:root[data-fit-mode="dark"]{${darkVariables}color-scheme:dark;}
@media(prefers-color-scheme:dark){:root:is([data-fit-mode="system"],:not([data-fit-mode])){${darkVariables}color-scheme:dark;}}`;

const appearanceScript = `(()=>{const key=${JSON.stringify(appearanceKey)};const apply=()=>{let saved;try{saved=localStorage.getItem(key)}catch{}const [mode]=(saved||'').split(':');document.documentElement.dataset.fitMode=${JSON.stringify(appearanceModes)}.includes(mode)?mode:${JSON.stringify(defaultAppearance.mode)};};apply();window.addEventListener('storage',event=>{if(event.key===key||event.key===null)apply();});})();`;

// nnkienn: dùng màu và chữ chung ở gốc ứng dụng web
export function Document({ children, locale }: { children: ReactNode; locale: Locale }) {
  return <html lang={locale} suppressHydrationWarning>
    <head>
      <style>{appearanceCss}</style>
      <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
      {["be-vietnam-pro-400", "lexend"].flatMap(font => ["vietnamese", "latin"].map(subset => {
        const href = `/fonts/${font}-${subset}.woff2`;
        return <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />;
      }))}
    </head>
    <body>{children}<RegisterWorker /></body>
  </html>;
}
