import Link from "next/link";
import { localizedPaths } from "@/app/localized-paths";
import type { ReactNode } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";

// nnkienn: khung trang điều hướng nhẹ cho máy tính và điện thoại
export function Shell({ children, actions, simple = false, locale = "vi" }: { children: ReactNode; actions?: ReactNode; simple?: boolean; locale?: Locale }) {
  const { t } = interfaceCopy(locale);
  return (
    <div className={simple ? "simple-mode" : undefined}>
      <header className="top">
        <div className="bar">
          <Link href={localizedPaths.home[locale]} className="brand">
            {/* nnkienn: biểu tượng nhẹ dùng chung với PWA */}
            <img src="/icon-192.png" width="36" height="36" alt="" />
            {t.brand}
          </Link>
          {actions && <div className="actions">{actions}</div>}
        </div>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">{t.medicalNote}</footer>
    </div>
  );
}

// nnkienn: thông báo trạng thái có thể đọc bằng trình đọc màn hình
export function Notice({ children, status = "status" }: { children: ReactNode; status?: "status" | "alert" }) {
  return <p className={status === "alert" ? "notice alert" : "notice"} role={status}>{children}</p>;
}
