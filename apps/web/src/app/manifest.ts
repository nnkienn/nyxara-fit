import type { MetadataRoute } from "next";
import { standard as t, theme } from "@nyxara-fit/shared";

// nnkienn: manifest có icon, tên và màu khi cài web lên màn hình chính
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: t.brand, short_name: t.brand, description: t.tagline, start_url: "/app", scope: "/",
    display: "standalone", lang: "vi", background_color: theme.background, theme_color: theme.primary,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
