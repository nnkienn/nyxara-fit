"use client";

import { useEffect } from "react";

// nnkienn: mở nội dung một lần và nghiêng lớp 3D theo con trỏ chuột
export function LandingMotion() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("landing-revealed");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.16 });
    for (const section of document.querySelectorAll("[data-fit-reveal]")) observer.observe(section);

    const stage = document.querySelector<HTMLElement>("[data-fit-orbit]");
    let bounds: DOMRect | undefined;
    let frame = 0;
    let x = 0;
    let y = 0;
    // nnkienn: đo kích thước vùng tương tác khi chuột đi vào
    function enter(event: PointerEvent) {
      if (event.pointerType === "mouse") bounds = stage?.getBoundingClientRect();
    }
    // nnkienn: giới hạn góc nghiêng và chỉ cập nhật lớp hình khi chuột di chuyển
    function move(event: PointerEvent) {
      if (!bounds || event.pointerType !== "mouse") return;
      x = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width) * 2 - 1));
      y = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height) * 2 - 1));
      if (frame) return;
      frame = requestAnimationFrame(() => {
        stage?.style.setProperty("--orbit-x", `${x * 8}deg`);
        stage?.style.setProperty("--orbit-y", `${y * -6}deg`);
        frame = 0;
      });
    }
    // nnkienn: dừng frame đang chờ và trả hình về góc mặc định
    function reset() {
      bounds = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      stage?.style.removeProperty("--orbit-x");
      stage?.style.removeProperty("--orbit-y");
    }
    stage?.addEventListener("pointerenter", enter);
    stage?.addEventListener("pointermove", move);
    stage?.addEventListener("pointerleave", reset);
    stage?.addEventListener("pointercancel", reset);
    return () => {
      observer.disconnect();
      stage?.removeEventListener("pointerenter", enter);
      stage?.removeEventListener("pointermove", move);
      stage?.removeEventListener("pointerleave", reset);
      stage?.removeEventListener("pointercancel", reset);
      reset();
    };
  }, []);
  return null;
}
