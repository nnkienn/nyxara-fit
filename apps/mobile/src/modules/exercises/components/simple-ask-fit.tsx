import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { View } from "react-native";
import { quotaExceeded, sendCoachMessage, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, ButtonSurface, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { WorkoutChoice } from "@/modules/workout/components/workout-controls";

type Answer = components["schemas"]["CoachAnswer"];

// nnkienn: 6d lối Hỏi Fit cho chế độ Đơn giản trên Expo — chữ ≥20 pt, nút ≥56 px, tối đa 2 nút/màn
export function SimpleAskFit({ onBack, onCaptureMeal }: {
  onBack: () => void; onCaptureMeal: () => void;
}) {
  const { t, easy } = useLanguage();
  const styles = useFitStyles();
  const copy = easy.askFit;
  const [step, setStep] = useState<"choice" | "presets" | "answer">("choice");
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [error, setError] = useState("");
  const [limited, setLimited] = useState(false);
  const [answer, setAnswer] = useState<Answer>();

  // nnkienn: gửi câu hỏi có sẵn hoặc xác nhận thay đổi, giữ chữ to và không thuật ngữ
  async function ask(message: string, decision?: { id: string; accept: boolean }) {
    if (busy) return;
    setBusy(true);
    setError("");
    setLimited(false);
    setProgress(undefined);
    setStep("answer");
    try {
      const result = await sendCoachMessage(
        nativeApi,
        {
          message,
          operation_id: randomUUID(),
          decision_id: decision?.id,
          accept: decision?.accept,
        },
        () => {},
        stepText => setProgress(stepText),
      );
      setAnswer(result);
    } catch (failure) {
      setLimited(quotaExceeded(failure));
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  if (step === "choice") {
    return <View style={{ gap: 12 }}>
      <Text style={styles.simpleBody}>{copy.hint}</Text>
      <Button large title={copy.captureMeal} onPress={onCaptureMeal} />
      <Button large variant="secondary" title={copy.presetQuestions} onPress={() => setStep("presets")} />
      <ButtonSurface accessibilityRole="button" accessibilityLabel={easy.back}
        style={{ minHeight: 56, justifyContent: "center", alignSelf: "flex-start" }} onPress={onBack}>
        <Text style={[styles.simpleBody, styles.link]}>{easy.back}</Text>
      </ButtonSurface>
    </View>;
  }

  if (step === "presets") {
    const chosen = copy.questions[selected] ?? copy.questions[0];
    return <View style={{ gap: 12 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.chooseQuestion} style={{ gap: 8 }}>
        {copy.questions.map((item, index) => (
          <WorkoutChoice key={item.label} label={item.label} large
            checked={selected === index} disabled={busy} onPress={() => setSelected(index)} />
        ))}
      </View>
      <Button large title={copy.sendQuestion} busy={busy} onPress={() => void ask(chosen.message)} />
      <Button large variant="secondary" title={easy.back} disabled={busy} onPress={() => setStep("choice")} />
    </View>;
  }

  const pendingId = answer?.confirmation_id ?? answer?.undo_id;
  return <View style={{ gap: 12 }}>
    {busy && <Text accessibilityLiveRegion="polite" style={styles.simpleBody}>{progress ?? copy.thinking}</Text>}
    {!busy && limited && <Notice text={easy.billing.exhausted} alert large />}
    {!busy && !limited && !!error && <Notice text={error} alert large />}
    {!busy && answer && (
      <Notice text={answer.message} alert={answer.status === "urgent"} large />
    )}
    {!busy && pendingId ? <>
      <Button large title={copy.confirmAction}
        onPress={() => void ask(copy.confirmAction, { id: pendingId, accept: true })} />
      <Button large variant="secondary" title={copy.cancelAction}
        onPress={() => void ask(copy.cancelAction, { id: pendingId, accept: false })} />
    </> : !busy && <>
      <Button large title={copy.askAnother} onPress={() => { setAnswer(undefined); setStep("presets"); }} />
      <Button large variant="secondary" title={easy.back} onPress={onBack} />
    </>}
  </View>;
}
