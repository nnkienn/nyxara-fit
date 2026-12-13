"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { QuotaNotice, quotaExceeded } from "@/modules/settings/components/billing-plan";
import { Link } from "@/i18n/navigation";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type Answer = components["schemas"]["CoachAnswer"];
type Turn = { id: number; question: string; answer?: Answer; error?: string; limited?: boolean; undone?: boolean; undoError?: string };
type History = components["schemas"]["CoachTurn"][];

// nnkienn: 4 cặp hỏi–đáp gần nhất gửi kèm để coach hiểu ngữ cảnh (backend giới hạn 8 lượt)
function chatHistory(turns: Turn[]): History {
  return turns.filter(turn => turn.answer).slice(-4).flatMap(turn => [
    { role: "user" as const, content: turn.question },
    { role: "assistant" as const, content: turn.answer!.message.slice(0, 1000) },
  ]);
}

// nnkienn: giữ đoạn dẫn và đường dẫn bài tập của từng câu trả lời
function QuestionSources({ sources }: { sources: Answer["sources"] }) {
  return sources?.map(source => <div className="fit-coach-source" key={source.id}>
    <Link href={`/exercises/${encodeURIComponent(source.exercise_id)}`}>{source.title}</Link>
    <p>{source.text}</p>
  </div>);
}

// nnkienn: hoàn tác bữa/cân coach vừa tự ghi; việc cần xác nhận thì mở đúng màn
function AnswerActions({ turn, onUndo }: { turn: Turn; onUndo: () => void }) {
  const { t } = useFitCopy();
  const answer = turn.answer!;
  if (turn.undone) return <p role="status">{t.coach.undone}</p>;
  return <>
    {turn.undoError && <p role="alert">{turn.undoError}</p>}
    {(answer.meal || answer.saved_weight || answer.saved_water) && <button className="text-button" type="button" onClick={onUndo}>{t.journal.undo}</button>}
    {answer.status === "review" && (answer.pain
      ? <Link href="/app/workout">{t.coach.openWorkout}</Link>
      : <Link href="/app/journal">{t.coach.openJournal}</Link>)}
  </>;
}

// nnkienn: chat coach dùng /coach/messages: ghi bữa, cân, xem lịch và hỏi bài trong một khung
export function ExerciseQuestions({ exerciseId, embedded = false, suggestions }: {
  exerciseId?: string; embedded?: boolean; suggestions?: readonly string[];
}) {
  const { t } = useFitCopy();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const nextId = useRef(0);
  const writing = useRef(false);
  const transcript = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = turns.at(-1);
  const busy = turns.some(turn => !turn.answer && !turn.error);

  useEffect(() => {
    const list = transcript.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns]);

  // nnkienn: gửi từng lượt và cập nhật đúng bong bóng khi có phản hồi hoặc thử lại
  async function ask(question: string, retryId?: number) {
    const message = question.trim();
    if (!message || writing.current) return;
    writing.current = true;
    const turn = { id: retryId ?? ++nextId.current, question: message };
    setTurns(current => retryId !== undefined
      ? current.map(item => item.id === retryId ? turn : item)
      : embedded ? [...current, turn] : [turn]);
    if (embedded && retryId === undefined) setDraft("");
    try {
      const answer = apiData(await browserApi.POST("/coach/messages", {
        body: { message, exercise_id: exerciseId, history: chatHistory(turns.filter(item => item.id !== retryId)) },
      }));
      setTurns(current => current.map(item => item.id === turn.id ? { ...turn, answer } : item));
    } catch (failure) {
      const error = errorText(failure, t.error);
      setTurns(current => current.map(item => item.id === turn.id ? { ...turn, error, limited: quotaExceeded(failure) } : item));
    } finally {
      writing.current = false;
    }
  }

  // nnkienn: xóa bữa, số cân hoặc lần uống nước của lượt này bằng API Nhật ký sẵn có
  async function undo(turn: Turn) {
    const answer = turn.answer!;
    try {
      if (answer.meal) apiData(await browserApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id: answer.meal.id } } }));
      if (answer.saved_weight) apiData(await browserApi.DELETE("/weight-logs/{day}", { params: { path: { day: answer.saved_weight.day } } }));
      if (answer.saved_water) apiData(await browserApi.DELETE("/water-logs/{entry_id}", { params: { path: { entry_id: answer.saved_water.id } } }));
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, undone: true } : item));
    } catch (failure) {
      const undoError = errorText(failure, t.error);
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, undoError } : item));
    }
  }

  if (!embedded) return <section className="panel flow">
    <h2>{exerciseId ? t.guide.askThis : t.guide.ask}</h2>
    {busy && <div className="flow" role="status"><FitMascotActivity compact /><p>{t.coach.thinking}</p></div>}
    <form method="post" className="flow" aria-busy={busy} onSubmit={event => { event.preventDefault(); void ask(draft); }}>
      <label>{t.guide.question}
        <input type="text" name="question" value={draft} onChange={event => setDraft(event.target.value)}
          maxLength={400} required disabled={busy} />
      </label>
      <button className="button" disabled={busy}>{busy ? t.loading : t.guide.sendQuestion}</button>
    </form>
    {latest?.limited ? <QuotaNotice /> : latest?.error && <Notice status="alert">{latest.error}</Notice>}
    {latest?.answer && <>
      <Notice status={latest.answer.status === "urgent" ? "alert" : "status"}>{latest.answer.message}</Notice>
      <QuestionSources sources={latest.answer.sources} />
      <AnswerActions turn={latest} onUndo={() => undo(latest)} />
    </>}
  </section>;

  return <section className="fit-coach-chat" aria-label={t.coach.name}>
    <div className="fit-coach-transcript" ref={transcript} role="log" aria-label={t.coach.name}>
      <div className="fit-coach-incoming">
        <Image src={fitMascot} alt="" width={28} height={28} />
        <p className="fit-coach-message"><span className="sr-only">{t.coach.name}. </span>{t.coach.askHint}</p>
      </div>
      {!turns.length && suggestions && <div className="fit-coach-suggestions">
        {suggestions.map(question => <button key={question} type="button" className="secondary" onClick={() => {
          input.current?.focus();
          void ask(question);
        }}>{question}</button>)}
      </div>}
      {turns.map(turn => <div className="fit-coach-turn" key={turn.id}>
        <p className="fit-coach-message fit-coach-outgoing"><span className="sr-only">{t.coach.you}. </span>{turn.question}</p>
        <div className="fit-coach-incoming">
          <Image src={fitMascot} alt="" width={28} height={28} />
          {turn.answer ? <div className="fit-coach-message" role={turn.answer.status === "urgent" ? "alert" : undefined}>
            <p><span className="sr-only">{t.coach.name}. </span>{turn.answer.message}</p>
            <QuestionSources sources={turn.answer.sources} />
            <AnswerActions turn={turn} onUndo={() => undo(turn)} />
          </div> : turn.limited ? <QuotaNotice /> : turn.error ? <div className="fit-coach-message fit-coach-error">
            <p role="alert">{turn.error}</p>
            <button className="text-button" type="button" disabled={busy} onClick={() => ask(turn.question, turn.id)}>{t.retry}</button>
          </div> : <p className="fit-coach-message fit-coach-pending" role="status">{t.coach.thinking}</p>}
        </div>
      </div>)}
    </div>
    <form method="post" className="fit-coach-composer" aria-busy={busy}
      onSubmit={event => { event.preventDefault(); void ask(draft); }}>
      <textarea ref={input} name="question" aria-label={t.guide.question} placeholder={t.coach.chatPlaceholder}
        value={draft} rows={1} maxLength={400} enterKeyHint="send"
        onChange={event => setDraft(event.target.value)} onKeyDown={event => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void ask(draft);
        }} />
      <button className="button icon-button" type="submit" aria-label={t.guide.sendQuestion} disabled={busy || !draft.trim()}>
        <NavIcon name="up" />
      </button>
    </form>
  </section>;
}
