"use client";

import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import { type ReactNode } from "react";
import { NavIcon } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import "@/modules/journal/nutrition.css";

// nnkienn: chỉ rõ bước thiết lập hiện tại và số bước còn lại
export function PlanSetup({ step, children }: { step: number; children: ReactNode }) {
  const { t } = useFitCopy();
  return <div className="plan-setup">
    <div className="setup-rail">
      <nav aria-label={t.setup.title} className="setup-nav">
        <p aria-hidden="true">{t.setup.title}</p>
        <ol className="setup-progress">
          {t.setup.steps.map((label, index) => {
            const done = index < step;
            return <li key={label} className={done ? "is-done" : undefined} aria-current={index === step ? "step" : undefined}>
              <span className="setup-step-marker" aria-hidden="true">{done ? <NavIcon name="check" /> : index + 1}</span><span>{label}</span>
            </li>;
          })}
        </ol>
      </nav>
      <div className="setup-guide">
        <Image src={fitMascot} alt="" loading="eager" sizes="(max-width: 759px) 52px, 175px" />
        <p>{t.coach.name}</p>
      </div>
    </div>
    <div className="setup-main flow">{children}</div>
  </div>;
}
