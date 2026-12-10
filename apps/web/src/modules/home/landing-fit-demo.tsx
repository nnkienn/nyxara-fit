"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { InterfaceCopy } from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/nav-icon";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: phát minh họa khi người dùng yêu cầu; hội thoại mẫu diễn một lần khi cuộn tới (hỏi, Fit gõ, trả lời)
export function LandingFitDemo({ copy }: { copy: InterfaceCopy["entry"]["fitDemo"] }) {
  const stage = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [chatSeen, setChatSeen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [wantsPlayback, setWantsPlayback] = useState(false);
  const playing = visible && wantsPlayback && !reducedMotion;

  useEffect(() => {
    if (!chat.current) return;
    // nnkienn: chỉ bắt đầu hội thoại khi khung chat đã lọt vào màn hình, diễn một lần rồi thôi theo dõi
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setChatSeen(true);
      observer.disconnect();
    }, { threshold: .35 });
    observer.observe(chat.current);
    return () => observer.disconnect();
  }, []);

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
    <figure className="fit-demo-example" ref={chat} data-play={chatSeen || undefined}>
      <figcaption>{copy.example}</figcaption>
      <ol>{copy.topics.map(({ question, answer }, index) => <li key={question} style={{ "--turn": index } as CSSProperties}>
        <p className="fit-demo-question">{question}</p>
        <div className="fit-demo-reply">
          <span className="fit-demo-typing" aria-hidden="true"><i /><i /><i /></span>
          <p className="fit-demo-answer">{answer}</p>
        </div>
      </li>)}</ol>
    </figure>
  </section>;
}
