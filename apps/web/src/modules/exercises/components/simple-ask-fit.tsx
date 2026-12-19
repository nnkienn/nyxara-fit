"use client";

import { useState } from "react";
import { quotaExceeded, sendCoachMessage, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";

type Answer = components["schemas"]["CoachAnswer"];

// nnkienn: 6d lối Hỏi Fit cho chế độ Đơn giản trên web — chữ ≥20pt, nút ≥56px, tối đa 2 nút/màn
export function SimpleAskFit({ onBack }: { onBack: () => void }) {
  const { t, easy } = useFitCopy();
  const copy = easy.askFit;
  const router = useRouter();
  const [step, setStep] = useState<"choice" | "presets" | "answer">("choice");
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [error, setError] = useState("");
  const [limited, setLimited] = useState(false);
  const [answer, setAnswer] = useState<Answer>();

  // nnkienn: gửi câu hỏi có sẵn hoặc xác nhận thay đổi qua cùng API /coach/messages
  async function ask(message: string, decision?: { id: string; accept: boolean }) {
    if (busy) return;
    setBusy(true);
    setError("");
    setLimited(false);
    setProgress(undefined);
    setStep("answer");
    try {
      const result = await sendCoachMessage(
        browserApi,
        {
          message,
          operation_id: crypto.randomUUID(),
          decision_id: decision?.id,
          accept: decision?.accept,
        },
        () => {},
        stepText => setProgress(stepText),
      );
      setAnswer(result);
    } catch (failure) {
      setLimited(quotaExceeded(failure));
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  if (step === "choice") {
    return <div className="flow">
      <p>{copy.hint}</p>
      <button type="button" className="button" onClick={() => router.push("/app/journal#meal-entry")}>
        {copy.captureMeal}
      </button>
      <button type="button" className="secondary" onClick={() => setStep("presets")}>
        {copy.presetQuestions}
      </button>
      <button type="button" className="text-button" onClick={onBack}>{easy.back}</button>
    </div>;
  }

  if (step === "presets") {
    const chosen = copy.questions[selected] ?? copy.questions[0];
    return <div className="flow">
      <fieldset aria-label={copy.chooseQuestion}>
        {copy.questions.map((item, index) => (
          <label key={item.label} className="check">
            <input type="radio" name="simple-fit-question" checked={selected === index}
              onChange={() => setSelected(index)} />
            {item.label}
          </label>
        ))}
      </fieldset>
      <button type="button" className="button" disabled={busy}
        onClick={() => void ask(chosen.message)}>
        {copy.sendQuestion}
      </button>
      <button type="button" className="secondary" disabled={busy}
        onClick={() => setStep("choice")}>
        {easy.back}
      </button>
    </div>;
  }

  const pendingId = answer?.confirmation_id ?? answer?.undo_id;
  return <div className="flow">
    {busy && <>
      <p role="status">{progress ?? copy.thinking}</p>
      <Loading lines={2} />
    </>}
    {!busy && limited && <Notice status="alert">{easy.billing.exhausted}</Notice>}
    {!busy && !limited && error && <Notice status="alert">{error}</Notice>}
    {!busy && answer && (
      <Notice status={answer.status === "urgent" ? "alert" : "status"}>{answer.message}</Notice>
    )}
    {!busy && pendingId ? <>
      <button type="button" className="button"
        onClick={() => void ask(copy.confirmAction, { id: pendingId, accept: true })}>
        {copy.confirmAction}
      </button>
      <button type="button" className="secondary"
        onClick={() => void ask(copy.cancelAction, { id: pendingId, accept: false })}>
        {copy.cancelAction}
      </button>
    </> : !busy && <>
      <button type="button" className="button" onClick={() => { setAnswer(undefined); setStep("presets"); }}>
        {copy.askAnother}
      </button>
      <button type="button" className="secondary" onClick={onBack}>
        {easy.back}
      </button>
    </>}
  </div>;
}
