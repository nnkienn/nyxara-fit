"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { CoachBubble } from "@/modules/health/components/coach-chat";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: hiển thị hỏi đáp bài tập và dẫn nguồn từ API
export function ExerciseQuestions({ exerciseId, embedded = false }: { exerciseId?: string; embedded?: boolean }) {
  const { t } = useFitCopy();
  const [answer, setAnswer] = useState<components["schemas"]["ExerciseAnswer"]>();
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: gửi câu hỏi qua cùng origin và xóa câu cũ trước lần hỏi mới
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const question = String(new FormData(form).get("question")).trim();
    if (!question || busy) return;
    setAnswer(undefined);
    setError("");
    setBusy(true);
    if (embedded) setSent(question);
    try {
      setAnswer(apiData(await browserApi.POST("/exercise-questions", {
        body: { question, exercise_id: exerciseId },
      })));
      if (embedded) form.reset();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className={embedded ? "flow" : "panel flow"} aria-label={embedded ? t.guide.ask : undefined}>
    {!embedded && <h2>{exerciseId ? t.guide.askThis : t.guide.ask}</h2>}
    {(embedded || busy) && <div className="coach-chat-messages">
      {embedded && sent && <CoachBubble reply><p>{sent}</p></CoachBubble>}
      <div role={answer?.status === "urgent" ? "alert" : "status"}>
        {busy && <CoachBubble><FitMascotActivity compact /><p>{t.coach.thinking}</p></CoachBubble>}
        {embedded && answer && <CoachBubble><p>{answer.message}</p></CoachBubble>}
      </div>
    </div>}
    <form method="post" onSubmit={ask} className="flow" aria-busy={busy}>
      <label>{t.guide.question}
        <input type="text" name="question" maxLength={400} required disabled={busy} />
      </label>
      <button className="button" disabled={busy}>{busy ? t.loading : t.guide.sendQuestion}</button>
    </form>
    {error && <Notice status="alert">{error}</Notice>}
    {!embedded && answer && <Notice status={answer.status === "urgent" ? "alert" : "status"}>{answer.message}</Notice>}
    {answer?.sources?.map((source) => <section className="flow" key={source.id}>
      <h3><Link href={`/exercises/${encodeURIComponent(source.exercise_id)}`}>{source.title}</Link></h3>
      <p>{source.text}</p>
    </section>)}
  </section>;
}
