import type { Metadata } from "next";
import { standard as t } from "@nyxara-fit/shared";
import { EntryPage } from "@/modules/auth/pages/entry-page";

export const metadata: Metadata = { title: t.register, robots: { index: false } };

// nnkienn: trang tạo tài khoản có đường dẫn riêng
export default function RegisterPage() {
  return <EntryPage mode="register" />;
}
