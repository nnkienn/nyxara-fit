"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type AnimationEvent } from "react";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: linh vật landing diễn một lần khi lọt vào màn hình và nhảy lên khi được rê hoặc chạm
export function LandingMascot({ className, sizes }: { className: string; sizes: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [hop, setHop] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      observer.disconnect();
    }, { threshold: .5 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // nnkienn: chỉ gỡ cú nhảy khi chính cú nhảy kết thúc, không phải màn chạy vào của ảnh bên trong
  function hopEnded(event: AnimationEvent) {
    if (event.target === event.currentTarget) setHop(false);
  }

  return <span ref={ref} className={`landing-mascot ${className}`} data-seen={seen || undefined}
    data-hop={hop || undefined} onPointerEnter={() => setHop(true)} onAnimationEnd={hopEnded}>
    <Image src={fitMascot} alt="" sizes={sizes} />
  </span>;
}
