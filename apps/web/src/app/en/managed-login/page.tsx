import { interfaceCopy } from "@nyxara-fit/shared";
import ManagedLogin from "@/modules/family/pages/managed-login";

export const metadata = { title: interfaceCopy("en").t.security.managedLogin, robots: { index: false } };

// nnkienn: giữ ngôn ngữ khi mở trang đăng nhập bằng mã gia đình
export default function Page() {
  return <ManagedLogin locale="en" />;
}
