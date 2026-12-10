"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { NavIcon } from "./nav-icon";

// nnkienn: dùng cùng disclosure cho các tùy chọn trên thanh đầu trang
export function HeaderDropdown({ label, trigger, children }: {
  label: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const dropdown = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  useEffect(() => {
    const details = dropdown.current;
    if (!details) return;

    // nnkienn: đóng khi tab hoặc bấm ra ngoài mà không giành lại tiêu điểm
    function dismiss(event: Event) {
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    }

    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);

  // nnkienn: trả tiêu điểm về nút mở sau khi chọn hoặc nhấn Escape
  function close() {
    if (dropdown.current) dropdown.current.open = false;
    summary.current?.focus({ preventScroll: true });
  }

  return <details ref={dropdown} className="header-dropdown" onKeyDown={event => {
    if (event.key !== "Escape" || !event.currentTarget.open) return;
    event.stopPropagation();
    event.preventDefault();
    close();
  }}>
    <summary ref={summary} aria-label={label} title={label}>
      {trigger}<NavIcon name="chevronDown" />
    </summary>
    <div className="header-dropdown-panel">{children(close)}</div>
  </details>;
}
