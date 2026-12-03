import { interfaceCopy } from "@nyxara-fit/shared";
import { EntryPage } from "@/modules/auth/pages/entry-page";

export const metadata = { title: interfaceCopy("en").t.register, robots: { index: false } };

// nnkienn: giữ tiếng Anh khi mở đăng ký từ trang chủ
export default function RegisterPage() {
  return <EntryPage locale="en" mode="register" />;
}
