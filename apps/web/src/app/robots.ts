import type { MetadataRoute } from "next";
import { publicSiteUrl } from "./site-url";

// nnkienn: chỉ chặn tài nguyên API để crawler đọc được noindex trên trang tài khoản
export default function robots(): MetadataRoute.Robots {
  const url = publicSiteUrl();
  return {
    rules: { userAgent: "*", disallow: "/api/" },
    sitemap: url ? new URL("/sitemap.xml", url).href : undefined,
  };
}
