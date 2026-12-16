import type { MetadataRoute } from "next";
import { localizedPaths } from "./localized-paths";
import { publicSiteUrl } from "./site-url";

// nnkienn: sitemap chỉ liệt kê các trang công khai tại tên miền được cấu hình
export default function sitemap(): MetadataRoute.Sitemap {
  const url = publicSiteUrl();
  const { home, guide, faq, privacy, terms } = localizedPaths;
  return url ? [home, guide, faq, privacy, terms].flatMap(paths =>
    Object.values(paths).map(path => ({ url: new URL(path, url).href }))) : [];
}
