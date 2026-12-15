"use client";

import { Link } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { FitMascotActivity } from "./fit-mascot-activity";

// nnkienn: hiển thị tiến trình và kết quả tạo lộ trình với linh vật Fit
export function PlanBuildStatus({ onOpen }: { onOpen?: () => void }) {
  const { t } = useFitCopy();
  const complete = Boolean(onOpen);
  return <section className="panel setup-card setup-wizard plan-result flow" data-complete={complete}>
    <FitMascotActivity />
    <header className="setup-heading" aria-live="polite">
      <h1 tabIndex={-1}>{complete ? t.setup.created : t.setup.creating}</h1>
      <p>{complete ? t.setup.createdHint : t.setup.creatingHint}</p>
    </header>
    {onOpen
      ? <button className="button" onClick={onOpen}>{t.setup.openPlan}</button>
      : <div className="fit-skeleton plan-build-track" aria-hidden="true" />}
    {complete && <Link className="secondary" href="/account?edit=notifications">{t.settings.reminders.intro}</Link>}
  </section>;
}
