"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { quotaExceeded, sendCoachFeedback, sendCoachMessage, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { analyzeChatPhoto, ChatPhotoBar, ChatPhotoCard, ChatPhotoPicker, type ChatPhotoEntry, type ChatPhotoKind } from "../components/chat-photo-card";
import { useFitCopy } from "@/i18n/copy";
import { QuotaNotice } from "@/modules/settings/components/billing-plan";
import { Link } from "@/i18n/navigation";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type Answer = components["schemas"]["CoachAnswer"];
type Suggestion = components["schemas"]["MealSuggestion"];
type Decision = { id: string; accept: boolean };
// nnkienn: giữ thêm bước tiến trình thật và thẻ ảnh inline (món ăn, nhãn, cân) trong từng lượt
type Turn = {
  id: string; question: string; decision?: Decision; progress?: string; partial?: string;
  answer?: Answer; photo?: ChatPhotoEntry; error?: string; limited?: boolean;
};

// nnkienn: hiển thị gọn danh sách món backend nhận diện dưới bong bóng chat, không tự tính số
function MealSuggestions({ suggestions }: { suggestions?: Suggestion[] }) {
  const { t } = useFitCopy();
  if (!suggestions?.length) return null;
  return <ul className="fit-coach-meals" aria-label={t.coach.mealSuggestions}>
    {suggestions.map((item, index) => {
      const label = item.food?.name ?? item.name;
      const amount = item.portion_text ?? (item.amount_g != null
        ? t.coach.suggestionGrams.replace("{grams}", String(item.amount_g))
        : null);
      const unmatched = item.item_kind === "unmatched";
      const status = item.calories != null
        ? t.coach.suggestionKcal.replace("{kcal}", String(item.calories))
        : unmatched
          ? t.coach.suggestionNotInCatalog
          : t.coach.suggestionMissingAmount;
      const closest = item.calories == null && item.candidates?.length
        ? t.coach.suggestionClosest.replace(
          "{names}", item.candidates.slice(0, 3).map(candidate => candidate.label.name).join(", "),
        )
        : null;
      return <li className="fit-coach-meal-item" key={`${item.food_id ?? item.name}-${index}`}>
        <div className="fit-coach-meal-row">
          <span className="fit-coach-meal-name">{label}{amount ? ` · ${amount}` : ""}</span>
          <span className={item.calories != null ? "fit-coach-meal-kcal" : "fit-coach-meal-pending"}>
            {status}
          </span>
        </div>
        {closest && <small className="fit-coach-meal-candidates">{closest}</small>}
      </li>;
    })}
  </ul>;
}

// nnkienn: giữ đoạn dẫn và đường dẫn bài tập của từng câu trả lời
function QuestionSources({ sources }: { sources: Answer["sources"] }) {
  return sources?.map(source => <div className="fit-coach-source" key={source.id}>
    <Link href={`/exercises/${encodeURIComponent(source.exercise_id)}`}>{source.title}</Link>
    <p>{source.text}</p>
  </div>);
}

// nnkienn: lưu đánh giá theo mã câu trả lời, chỉ đính kèm câu hỏi khi chủ động chọn
function AnswerFeedback({ callId, question }: { callId: string; question: string }) {
  const { t } = useFitCopy();
  const copy = t.feedback;
  const [vote, setVote] = useState<components["schemas"]["CoachFeedback"]>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const shared = !!vote?.share_question;

  // nnkienn: bỏ chọn sẽ xoá câu hỏi đã gửi cùng phản hồi
  async function rate(feedback: components["schemas"]["CoachFeedback"]["feedback"], share = false) {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      setVote(await sendCoachFeedback(browserApi, callId, feedback, share ? question : undefined));
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setSending(false);
    }
  }

  return <div className="fit-coach-feedback">
    <div className="fit-feedback-row" role="group" aria-label={copy.thanks}>
      {(["up", "down"] as const).map(value => <button type="button" key={value} className="fit-feedback-btn"
        aria-label={copy[value]} title={copy[value]} aria-pressed={vote?.feedback === value}
        disabled={sending} onClick={() => rate(value, value === "down" && shared)}>
        <span className={value === "down" ? "fit-feedback-down" : undefined}><NavIcon name="thumbUp" /></span>
      </button>)}
      {vote && !error && <small role="status" className="fit-feedback-thanks">{copy.thanks}</small>}
    </div>
    {vote?.feedback === "down" && <label className="fit-coach-share">
      <input type="checkbox" checked={shared} disabled={sending} onChange={event => rate("down", event.target.checked)} />
      <span>{copy.share}</span>
    </label>}
    {error && <Notice status="alert">{error}</Notice>}
  </div>;
}

// nnkienn: xác nhận đề xuất, hoàn tác cân và mở Nhật ký khi còn món chưa đủ thông tin
function AnswerActions({ answer, decide, busy }: {
  answer: Answer; decide: (label: string, decision: Decision) => void; busy: boolean;
}) {
  const { t } = useFitCopy();
  const id = answer.confirmation_id;
  const needsJournal = answer.review_destination === "journal"
    && !!answer.suggestions?.some(item => item.calories == null);
  if (id) return <>
    <button className="text-button" type="button" disabled={busy}
      onClick={() => decide(t.coach.confirmAction, { id, accept: true })}>{t.coach.confirmAction}</button>
    <button className="text-button" type="button" disabled={busy}
      onClick={() => decide(t.coach.cancelAction, { id, accept: false })}>{t.coach.cancelAction}</button>
    {needsJournal && <Link href="/app/journal">{t.coach.openJournal}</Link>}
  </>;
  const undo = answer.undo_id;
  if (undo) return <button className="text-button" type="button" disabled={busy}
    onClick={() => decide(t.coach.undoWeight, { id: undo, accept: true })}>{t.coach.undoWeight}</button>;
  if (answer.status !== "review" || !answer.review_destination) return false;
  return answer.review_destination === "workout"
    ? <Link href="/app/workout">{t.coach.openWorkout}</Link>
    : <Link href="/app/journal">{t.coach.openJournal}</Link>;
}

// nnkienn: chat coach dùng /coach/messages: ghi bữa, chụp món, cân, xem lịch và hỏi bài
export function ExerciseQuestions({ exerciseId, embedded = false, suggestions }: {
  exerciseId?: string; embedded?: boolean; suggestions?: readonly string[];
}) {
  const { t } = useFitCopy();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const writing = useRef(false);
  const transcript = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = turns.at(-1);
  const busy = turns.some(turn => !turn.answer && !turn.photo && !turn.error && !turn.limited)
    || turns.some(turn => turn.photo?.loading);

  // nnkienn: 6e đính ảnh món/nhãn/cân và dựng thẻ xem trước ngay trong bong bóng chat
  async function attachPhoto(kind: ChatPhotoKind, file: File) {
    setPhotoMenuOpen(false);
    const id = crypto.randomUUID();
    const label = kind === "meal" ? t.coach.photoMeal : kind === "label" ? t.coach.photoLabel : t.coach.photoScale;
    const entry: ChatPhotoEntry = { id, kind, loading: true };
    const turn: Turn = { id, question: label, photo: entry };
    setTurns(current => [...current, turn]);
    try {
      const result = await analyzeChatPhoto(kind, file);
      setTurns(current => current.map(item => item.id === id ? {
        ...item,
        photo: { ...entry, loading: false, ...result },
      } : item));
    } catch (failure) {
      const limited = quotaExceeded(failure);
      const error = errorText(failure, t.journal.photoInvalid, t.offline);
      setTurns(current => current.map(item => item.id === id ? {
        ...item,
        photo: { ...entry, loading: false, limited, error: limited ? undefined : error },
      } : item));
    }
  }

  useEffect(() => {
    const list = transcript.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns]);

  // nnkienn: gửi từng lượt, hiển thị tiến trình thật theo bước công cụ và cập nhật bong bóng
  async function ask(question: string, retry?: Turn, decision?: Decision) {
    const message = question.trim();
    if (!message || writing.current) return;
    writing.current = true;
    const turn: Turn = { id: retry?.id ?? crypto.randomUUID(),
      question: message, decision: retry?.decision ?? decision };
    setTurns(current => retry !== undefined
      ? current.map(item => item.id === retry.id ? turn : item)
      : embedded ? [...current, turn] : [turn]);
    if (embedded && retry === undefined) setDraft("");
    try {
      const answer = await sendCoachMessage(
        browserApi,
        {
          message, exercise_id: exerciseId, operation_id: turn.id,
          decision_id: turn.decision?.id, accept: turn.decision?.accept,
        },
        partial => setTurns(current => current.map(item => item.id === turn.id ? { ...item, partial } : item)),
        progress => setTurns(current => current.map(item => item.id === turn.id ? { ...item, progress } : item)),
      );
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, answer } : item));
    } catch (failure) {
      const error = errorText(failure, t.error);
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, error, limited: quotaExceeded(failure) } : item));
    } finally {
      writing.current = false;
    }
  }

  if (!embedded) return <section className="fit-exercise-ask">
    <header className="fit-exercise-ask-head">
      <Image src={fitMascot} alt="" width={38} height={38} />
      <div>
        <h2>{exerciseId ? t.guide.askThis : t.guide.ask}</h2>
        <p>{t.coach.askHint}</p>
      </div>
    </header>
    {busy && <div className="flow" role="status"><FitMascotActivity compact /><p>{latest?.partial ?? latest?.progress ?? t.coach.thinking}</p></div>}
    <form method="post" className="fit-exercise-ask-form" aria-busy={busy} onSubmit={event => { event.preventDefault(); void ask(draft); }}>
      <input type="text" name="question" aria-label={t.guide.question} placeholder={t.guide.question}
        value={draft} onChange={event => setDraft(event.target.value)} maxLength={400} required disabled={busy} />
      <button className="button" disabled={busy || !draft.trim()}>{busy ? t.loading : t.guide.sendQuestion}</button>
    </form>
    {latest?.limited ? <QuotaNotice /> : latest?.error && <Notice status="alert">{latest.error}</Notice>}
    {latest?.answer && <div className="fit-exercise-answer" data-urgent={latest.answer.status === "urgent" || undefined}
      role={latest.answer.status === "urgent" ? "alert" : "status"}>
      <p>{latest.answer.message}</p>
      <MealSuggestions suggestions={latest.answer.suggestions} />
      <QuestionSources sources={latest.answer.sources} />
      {latest.answer.call_id && <AnswerFeedback key={latest.answer.call_id} callId={latest.answer.call_id} question={latest.question} />}
      <AnswerActions answer={latest.answer} busy={busy} decide={(label, decision) => ask(label, undefined, decision)} />
    </div>}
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
      {turns.map((turn, index) => <div className="fit-coach-turn" key={turn.id}>
        <p className="fit-coach-message fit-coach-outgoing"><span className="sr-only">{t.coach.you}. </span>{turn.question}</p>
        <div className="fit-coach-incoming">
          <Image src={fitMascot} alt="" width={28} height={28} />
          <div className="fit-coach-stack">
            {turn.photo ? <ChatPhotoCard entry={turn.photo} /> : turn.answer ? <>
              <div className="fit-coach-message" role={turn.answer.status === "urgent" ? "alert" : undefined}>
                <p><span className="sr-only">{t.coach.name}. </span>{turn.answer.message}</p>
                <QuestionSources sources={turn.answer.sources} />
              </div>
              <MealSuggestions suggestions={turn.answer.suggestions} />
              {!turns.some(item => item.answer && item.decision?.id &&
                (item.decision.id === turn.answer?.confirmation_id || item.decision.id === turn.answer?.undo_id)) &&
                <div className="fit-coach-actions">
                  <AnswerActions answer={turn.answer} busy={busy} decide={(label, decision) => ask(label, undefined, decision)} />
                </div>}
              {turn.answer.call_id && <AnswerFeedback callId={turn.answer.call_id} question={turn.question} />}
              {/* nnkienn: 6c gợi ý trả lời nhanh theo bối cảnh do backend trả về cho lượt mới nhất */}
              {index === turns.length - 1 && !busy && !!turn.answer.suggested_replies?.length && (
                <div className="fit-coach-suggestions">
                  {turn.answer.suggested_replies.map(reply => (
                    <button key={reply} type="button" className="secondary" onClick={() => {
                      input.current?.focus();
                      void ask(reply);
                    }}>{reply}</button>
                  ))}
                </div>
              )}
            </> : turn.limited ? <QuotaNotice /> : turn.error ? <>
              <div className="fit-coach-message fit-coach-error"><p role="alert">{turn.error}</p></div>
              <button className="text-button" type="button" disabled={busy} onClick={() => ask(turn.question, turn)}>{t.retry}</button>
            </> : <p className="fit-coach-message fit-coach-pending" aria-live={turn.partial ? "off" : "polite"}>{turn.partial ?? turn.progress ?? t.coach.thinking}</p>}
          </div>
        </div>
      </div>)}
    </div>
    <form method="post" className="fit-coach-composer" aria-busy={busy}
      onSubmit={event => { event.preventDefault(); void ask(draft); }}>
      {/* nnkienn: 6e thanh chọn loại ảnh đặt gọn trên ô nhập */}
      {photoMenuOpen && <ChatPhotoBar disabled={busy} onSelect={(kind, file) => void attachPhoto(kind, file)} />}
      <div className="fit-coach-field">
        {/* nnkienn: 6e nút camera mở thanh đính ảnh món, nhãn hoặc cân ngay trong chat */}
        <ChatPhotoPicker disabled={busy} open={photoMenuOpen}
          onToggle={() => setPhotoMenuOpen(value => !value)} />
        <textarea ref={input} name="question" aria-label={t.guide.question} placeholder={t.coach.chatPlaceholder}
          value={draft} rows={1} maxLength={400} enterKeyHint="send" autoComplete="off"
          onChange={event => setDraft(event.target.value)} onKeyDown={event => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void ask(draft);
          }} />
        <button className="fit-coach-send" type="submit" aria-label={t.guide.sendQuestion} disabled={busy || !draft.trim()}>
          <NavIcon name="up" />
        </button>
      </div>
    </form>
  </section>;
}
