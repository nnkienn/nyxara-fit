import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { CoachBubble } from "@/modules/health/components/coach-setup";
import { FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

// nnkienn: hỏi đáp bản native dùng cùng hợp đồng và nguồn đã được backend kiểm tra
export function ExerciseQuestions({ exerciseId, embedded = false }: { exerciseId?: string; embedded?: boolean }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [answer, setAnswer] = useState<components["schemas"]["ExerciseAnswer"]>();
  const [question, setQuestion] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: giữ câu hỏi trong màn hiện tại và chỉ gửi khi người dùng bấm
  async function ask() {
    const message = question.trim();
    if (!message || busy) return;
    setAnswer(undefined);
    setError("");
    setBusy(true);
    if (embedded) setSent(message);
    try {
      setAnswer(apiData(await nativeApi.POST("/exercise-questions", {
        body: { question: message, exercise_id: exerciseId },
      })));
      if (embedded) setQuestion("");
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return <View style={embedded ? styles.row : styles.panel}>
    {!embedded && <Text accessibilityRole="header" style={styles.header}>{exerciseId ? t.guide.askThis : t.guide.ask}</Text>}
    {embedded && sent ? <CoachBubble text={sent} reply /> : null}
    {(busy || embedded && answer) ? <View style={styles.row} accessibilityRole={answer?.status === "urgent" ? "alert" : undefined}
      accessibilityLiveRegion={answer?.status === "urgent" ? "assertive" : "polite"}>
      {busy && <FitMascotActivity compact />}
      <CoachBubble text={busy ? t.coach.thinking : answer?.message ?? ""} />
    </View> : null}
    <Text style={styles.body}>{t.guide.question}</Text>
    <TextInput accessibilityLabel={t.guide.question} style={styles.input} value={question}
      onChangeText={setQuestion} maxLength={400} editable={!busy} />
    <Button title={busy ? t.loading : t.guide.sendQuestion} disabled={busy || !question.trim()} onPress={ask} />
    {error ? <Notice text={error} alert /> : null}
    {!embedded && answer && <Notice text={answer.message} alert={answer.status === "urgent"} />}
    {answer?.sources?.map((source) => <View style={styles.row} key={source.id}>
      {source.exercise_id === exerciseId
        ? <Text style={styles.header}>{source.title}</Text>
        : <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }}
            onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: source.exercise_id } })}>
            <Text style={styles.link}>{source.title}</Text>
          </Pressable>}
      <Text style={styles.body}>{source.text}</Text>
    </View>)}
  </View>;
}
