"use client";

import { useState } from "react";
import type { InterfaceCopy } from "@nyxara-fit/shared";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: trình diễn bộ động tác của Fit với nút phát và tạm dừng
export function LandingFitDemo({ copy }: { copy: InterfaceCopy["entry"]["fitDemo"] }) {
  const [playing, setPlaying] = useState(false);
  const [topic, setTopic] = useState(0);
  const sample = copy.topics[topic];
  return <section id="fit-demo" className="landing-wrap fit-demo" aria-labelledby="fit-demo-title" data-fit-reveal>
    <div className="fit-demo-copy">
      <p className="fit-demo-kicker">{copy.label}</p>
      <h2 id="fit-demo-title">{copy.title}</h2>
      <p>{copy.body}</p>
    </div>
    <div className="fit-demo-stage" data-playing={playing} id="fit-demo-motion">
      <FitMascotActivity playing={playing} />
      <button type="button" className="button" aria-controls="fit-demo-motion" onClick={() => setPlaying(current => !current)}>
        <span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span>{playing ? copy.pause : copy.play}
      </button>
    </div>
    <div className="fit-demo-interactive">
      <div className="fit-demo-topics">
        {copy.topics.map(({ label }, index) => <button key={label} type="button" aria-pressed={index === topic}
          aria-controls="fit-example" onClick={() => setTopic(index)}>{label}</button>)}
      </div>
      <div className="fit-demo-example" id="fit-example" aria-live="polite">
        <div key={sample.label} className="fit-demo-response">
          <p className="fit-demo-caption">{topic === 2 ? copy.upcoming : copy.example}</p>
          <p className="fit-demo-question">{sample.question}</p>
          <p>{sample.answer}</p>
        </div>
      </div>
    </div>
  </section>;
}
