import { interfaceCopy } from "@nyxara-fit/shared";
import { EntryPage } from "@/modules/auth/pages/entry-page";

export const metadata = { title: interfaceCopy("en").t.login, robots: { index: false } };

// nnkienn: giữ tiếng Anh khi mở đăng nhập từ trang chủ
export default function LoginPage() {
  return <EntryPage locale="en" />;
}
