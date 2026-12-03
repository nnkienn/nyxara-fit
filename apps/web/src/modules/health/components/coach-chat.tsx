import type { ReactNode } from "react";
import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: hiển thị tên người nói và căn bong bóng theo vai trò
export function CoachBubble({ children, reply = false }: { children: ReactNode; reply?: boolean }) {
  const { t } = useFitCopy();
  return <div className={reply ? "coach-bubble coach-bubble-user" : "coach-bubble"}>
    <p className="coach-speaker">{!reply && <Image className="fit-bot-avatar" src={fitMascot} alt="" width={22} height={22} />}
      {reply ? t.coach.you : t.coach.name}</p>
    <div className="coach-bubble-copy">{children}</div>
  </div>;
}

// nnkienn: nhận diện người hướng dẫn trên màn xác minh và tổng quan
export function CoachIntro({ title, hint }: {
  title: string; hint: string;
}) {
  const { t } = useFitCopy();
  return <header className="setup-heading coach-heading">
    <div className="coach-identity"><Image className="fit-bot-avatar" src={fitMascot} alt="" width={44} height={44} /><span>{t.coach.name}</span></div>
    <div className="coach-prompt">
      <h1 tabIndex={-1}>{title}</h1>
      {hint && <p>{hint}</p>}
    </div>
  </header>;
}
