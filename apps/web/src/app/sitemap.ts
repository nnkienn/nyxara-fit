import type { MetadataRoute } from "next";
import { localizedPaths } from "./localized-paths";
import { publicSiteUrl } from "./site-url";

// nnkienn: sitemap chỉ liệt kê các trang công khai tại tên miền được cấu hình
export default function sitemap(): MetadataRoute.Sitemap {
  const url = publicSiteUrl();
  return url ? [...Object.values(localizedPaths.home), ...Object.values(localizedPaths.guide)].map((path) => ({ url: new URL(path, url).href })) : [];
}
