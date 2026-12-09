"use client";

import { useEffect, useRef, useState } from "react";
import type { InterfaceCopy } from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/nav-icon";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: phát minh họa khi người dùng yêu cầu và giữ ví dụ đọc được khi tắt script
export function LandingFitDemo({ copy }: { copy: InterfaceCopy["entry"]["fitDemo"] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [wantsPlayback, setWantsPlayback] = useState(false);
  const playing = visible && wantsPlayback && !reducedMotion;

  useEffect(() => {
    if (!stage.current) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    // nnkienn: áp dụng lựa chọn giảm chuyển động ngay cả khi đang mở trang
    function updatePreference() {
      setReducedMotion(preference.matches);
      if (preference.matches) setWantsPlayback(false);
    }
    updatePreference();
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(stage.current);
    preference.addEventListener("change", updatePreference);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", updatePreference);
    };
  }, []);

  return <section id="fit-demo" className="landing-wrap fit-demo" aria-labelledby="fit-demo-title">
    <div className="fit-demo-copy">
      <h2 id="fit-demo-title" className="landing-section-title">{copy.title}</h2>
      <p>{copy.body}</p>
    </div>
    <div className="fit-demo-stage" id="fit-demo-motion" ref={stage}>
      <FitMascotActivity playing={playing} />
      {!reducedMotion && <button type="button" className="secondary" aria-controls="fit-demo-motion" onClick={() => setWantsPlayback(!wantsPlayback)}>
        <NavIcon name={wantsPlayback ? "pause" : "play"} />{wantsPlayback ? copy.pause : copy.play}
      </button>}
    </div>
    <div className="fit-demo-example" id="fit-example" role="group" aria-label={copy.example}>
      {copy.topics.map(({ label, question, answer }, index) =>
        <details key={label} name="fit-demo-topic" open={index === 0}>
          <summary>{label}<NavIcon name="chevronDown" /></summary>
          <p className="fit-demo-question">{question}</p>
          <p>{answer}</p>
        </details>)}
    </div>
  </section>;
}
