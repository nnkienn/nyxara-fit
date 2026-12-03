import { interfaceCopy } from "@nyxara-fit/shared";
import ForgotPassword from "@/modules/auth/pages/forgot-password";

export const metadata = { title: interfaceCopy("en").t.security.forgotPassword, robots: { index: false } };

// nnkienn: giữ ngôn ngữ khi mở trang quên mật khẩu
export default function Page() {
  return <ForgotPassword locale="en" />;
}
