"use client";

import { useFitCopy } from "@/i18n/copy";
import { FitMascotActivity } from "./fit-mascot-activity";

// nnkienn: hiển thị Fit đang tập và kết quả tạo lộ trình
export function PlanBuildStatus({ onOpen }: { onOpen?: () => void }) {
  const { t } = useFitCopy();
  const complete = Boolean(onOpen);
  return <section className="panel setup-card setup-wizard plan-result flow" data-complete={complete}>
    <FitMascotActivity complete={complete} />
    <header className="setup-heading" aria-live="polite">
      <h1 tabIndex={-1}>{complete ? t.setup.created : t.setup.creating}</h1>
      <p>{complete ? t.setup.createdHint : t.setup.creatingHint}</p>
    </header>
    {onOpen
      ? <button className="button" onClick={onOpen}>{t.setup.openPlan}</button>
      : <div className="plan-build-track" aria-hidden="true"><span /></div>}
  </section>;
}
