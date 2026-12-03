import type { ReactNode } from "react";
import { Document, siteMetadata, siteViewport } from "@/components/layout/document";

export const metadata = siteMetadata("en");
export const viewport = siteViewport;

// nnkienn: khai báo tiếng Anh trong HTML được render tĩnh
export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <Document locale="en">{children}</Document>;
}
