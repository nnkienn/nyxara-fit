"use client";

import { useEffect, useRef, useState } from "react";

// nnkienn: đếm số mượt theo vòng tiến độ khi mở màn hoặc cập nhật dữ liệu, tôn trọng prefers-reduced-motion
export function AnimatedNumber({
  value,
  locale,
  maximumFractionDigits = 0,
  duration = 680,
}: {
  value: number;
  locale: string;
  maximumFractionDigits?: number;
  duration?: number;
}) {
  const [display, setDisplay] = useState(value);
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const reduced = typeof window !== "undefined"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !Number.isFinite(value)) {
      previous.current = value;
      setDisplay(value);
      return;
    }

    const from = previous.current ?? 0;
    previous.current = value;
    if (from === value) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const elapsed = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplay(from + (value - from) * eased);
      if (elapsed < 1) {
        frame = window.requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value, duration]);

  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits }).format(
    maximumFractionDigits === 0 ? Math.round(display) : display,
  );
  return <>{formatted}</>;
}
