import type { ReactNode } from "react";
import { Document, siteMetadata, siteViewport } from "@/components/layout/document";

export const metadata = siteMetadata("vi");
export const viewport = siteViewport;

// nnkienn: trang tiếng Việt giữ nguyên URL hiện có
export default function VietnameseLayout({ children }: { children: ReactNode }) {
  return <Document locale="vi">{children}</Document>;
}
