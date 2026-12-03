import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { robots: { index: false } };

// nnkienn: giữ các màn thao tác tài khoản ngoài chỉ mục tìm kiếm
export default function PrivateLayout({ children }: { children: ReactNode }) {
  return children;
}
