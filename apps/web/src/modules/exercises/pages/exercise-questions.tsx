"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiData, standard as t, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";

// nnkienn: hiển thị hỏi đáp bài tập và dẫn nguồn từ API
export function ExerciseQuestions({ exerciseId }: { exerciseId?: string }) {
  const [answer, setAnswer] = useState<components["schemas"]["ExerciseAnswer"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: gửi câu hỏi qua cùng origin và xóa câu cũ trước lần hỏi mới
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = String(new FormData(event.currentTarget).get("question")).trim();
    if (!question || busy) return;
    setAnswer(undefined);
    setError("");
    setBusy(true);
    try {
      setAnswer(apiData(await browserApi.POST("/exercise-questions", {
        body: { question, exercise_id: exerciseId },
      })));
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel flow">
    <h2>{exerciseId ? t.guide.askThis : t.guide.ask}</h2>
    <form method="post" onSubmit={ask} className="flow" aria-busy={busy}>
      <label>{t.guide.question}
        <input type="text" name="question" maxLength={400} required disabled={busy} />
      </label>
      <button className="button" disabled={busy}>{busy ? t.loading : t.guide.sendQuestion}</button>
    </form>
    {error && <Notice status="alert">{error}</Notice>}
    {answer && <Notice status={answer.status === "urgent" ? "alert" : "status"}>{answer.message}</Notice>}
    {answer?.sources?.map((source) => <section className="flow" key={source.id}>
      <h3><Link href={`/exercises/${encodeURIComponent(source.exercise_id)}`}>{source.title}</Link></h3>
      <p>{source.text}</p>
    </section>)}
  </section>;
}
