import type { Metadata } from "next";
import { standard as t } from "@nyxara-fit/shared";
import { EntryPage } from "@/modules/auth/pages/entry-page";

export const metadata: Metadata = { title: t.login, robots: { index: false } };

// nnkienn: trang đăng nhập có đường dẫn riêng
export default function LoginPage() {
  return <EntryPage />;
}
