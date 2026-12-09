"use client";

import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
import { fitRepMs, startFitRoutine, type FitMove } from "@nyxara-fit/shared";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: dùng linh vật tĩnh trong app và giữ phần minh họa tập ở landing
export function FitMascotActivity({ compact = false, playing }: {
  compact?: boolean; playing?: boolean;
}) {
  const [move, setMove] = useState<FitMove>("press");
  useEffect(() => {
    if (playing) return startFitRoutine(setMove);
  }, [playing]);

  if (playing === undefined) return <Image className="fit-status-mascot" src={fitMascot} alt="" sizes={compact ? "64px" : "128px"} data-compact={compact || undefined} />;

  const activity = move;
  return <div className="fit-bot-scene"
    data-activity={activity} data-animate={playing} aria-hidden="true"
    style={{ "--fit-rep": `${fitRepMs[activity]}ms` } as CSSProperties}>
    <div className="fit-bot">
      <span className="fit-bot-shadow" />
      {activity === "rope" && <span className="fit-bot-rope" />}
      {activity === "pushup" && <span className="fit-bot-mat" />}
      <span className="fit-bot-arm fit-bot-arm-left">{activity === "press" && <span className="fit-bot-weight" />}</span>
      <span className="fit-bot-arm fit-bot-arm-right">{activity === "press" && <span className="fit-bot-weight" />}</span>
      <Image className="fit-bot-art" src={fitMascot} alt="" width={142} height={158} />
    </div>
  </div>;
}
