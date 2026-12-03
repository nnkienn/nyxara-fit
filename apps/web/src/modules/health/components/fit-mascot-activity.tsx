"use client";

import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
import { fitRepMs, startFitRoutine, type FitMove } from "@nyxara-fit/shared";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: Fit vận động trong lúc đợi lộ trình hoặc câu trả lời
export function FitMascotActivity({ complete = false, compact = false, playing }: {
  complete?: boolean; compact?: boolean; playing?: boolean;
}) {
  const [move, setMove] = useState<FitMove>("press");
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    if (complete) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop: (() => void) | undefined;
    // nnkienn: dừng luân phiên ngay khi người dùng bật giảm chuyển động
    function updateMotion() {
      stop?.();
      const enabled = playing ?? !media.matches;
      setAnimate(enabled);
      stop = enabled ? startFitRoutine(setMove) : undefined;
    }
    updateMotion();
    media.addEventListener("change", updateMotion);
    return () => { stop?.(); media.removeEventListener("change", updateMotion); };
  }, [complete, playing]);

  const activity = complete ? "press" : move;
  return <div className="fit-bot-scene" data-compact={compact || undefined} data-complete={complete}
    data-activity={activity} data-animate={!complete && animate} aria-hidden="true"
    style={{ "--fit-rep": `${fitRepMs[activity]}ms` } as CSSProperties}>
    <div className="fit-bot">
      <span className="fit-bot-shadow" />
      {activity === "rope" && <span className="fit-bot-rope" />}
      {activity === "pushup" && <span className="fit-bot-mat" />}
      <span className="fit-bot-arm fit-bot-arm-left">{activity === "press" && <span className="fit-bot-weight" />}</span>
      <span className="fit-bot-arm fit-bot-arm-right">{activity === "press" && <span className="fit-bot-weight" />}</span>
      <Image className="fit-bot-art" src={fitMascot} alt="" width={142} height={158} />
      {complete && <span className="fit-bot-badge">✓</span>}
    </div>
  </div>;
}
