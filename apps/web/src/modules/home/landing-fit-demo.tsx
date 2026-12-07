"use client";

import { useEffect, useRef, useState } from "react";
import type { InterfaceCopy } from "@nyxara-fit/shared";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: tự chạy khi vùng trình diễn vào màn hình và giữ lựa chọn tạm dừng
export function LandingFitDemo({ copy }: { copy: InterfaceCopy["entry"]["fitDemo"] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [manualPlaying, setManualPlaying] = useState<boolean>();
  const [topic, setTopic] = useState(0);
  const sample = copy.topics[topic];
  const wantsPlayback = manualPlaying ?? !reducedMotion;
  const playing = visible && wantsPlayback;

  useEffect(() => {
    if (!stage.current) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    // nnkienn: áp dụng lựa chọn giảm chuyển động ngay cả khi đang mở trang
    function updatePreference() {
      setReducedMotion(preference.matches);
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

  return <section id="fit-demo" className="landing-wrap fit-demo" aria-labelledby="fit-demo-title" data-fit-reveal>
    <div className="fit-demo-copy">
      <p className="fit-demo-kicker">{copy.label}</p>
      <h2 id="fit-demo-title">{copy.title}</h2>
      <p>{copy.body}</p>
    </div>
    <div className="fit-demo-stage" id="fit-demo-motion" ref={stage}>
      <FitMascotActivity playing={playing} />
      <button type="button" className="secondary" aria-controls="fit-demo-motion" onClick={() => setManualPlaying(!wantsPlayback)}>
        <span aria-hidden="true">{wantsPlayback ? "Ⅱ" : "▶"}</span>{wantsPlayback ? copy.pause : copy.play}
      </button>
    </div>
    <div className="fit-demo-interactive">
      <div className="fit-demo-topics">
        {copy.topics.map(({ label }, index) => <button key={label} type="button" className="segment-button" aria-pressed={index === topic}
          aria-controls="fit-example" onClick={() => setTopic(index)}>{label}</button>)}
      </div>
      <div className="fit-demo-example" id="fit-example" aria-live="polite">
        <div key={sample.label} className="fit-demo-response">
          <p className="fit-demo-caption">{copy.example}</p>
          <p className="fit-demo-question">{sample.question}</p>
          <p>{sample.answer}</p>
        </div>
      </div>
    </div>
  </section>;
}
