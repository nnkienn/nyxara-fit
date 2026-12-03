import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, styles } from "@/components/ui/primitives";

// nnkienn: hỏi đáp bản native dùng cùng hợp đồng và nguồn đã được backend kiểm tra
export function ExerciseQuestions({ exerciseId }: { exerciseId?: string }) {
  const { t } = useLanguage();
  const [answer, setAnswer] = useState<components["schemas"]["ExerciseAnswer"]>();
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: giữ câu hỏi trong màn hiện tại và chỉ gửi khi người dùng bấm
  async function ask() {
    if (!question.trim() || busy) return;
    setAnswer(undefined);
    setError("");
    setBusy(true);
    try {
      setAnswer(apiData(await nativeApi.POST("/exercise-questions", {
        body: { question: question.trim(), exercise_id: exerciseId },
      })));
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.header}>{exerciseId ? t.guide.askThis : t.guide.ask}</Text>
    <Text style={styles.body}>{t.guide.question}</Text>
    <TextInput accessibilityLabel={t.guide.question} style={styles.input} value={question}
      onChangeText={setQuestion} maxLength={400} editable={!busy} />
    <Button title={busy ? t.loading : t.guide.sendQuestion} disabled={busy || !question.trim()} onPress={ask} />
    {error ? <Notice text={error} alert /> : null}
    {answer && <Notice text={answer.message} alert={answer.status === "urgent"} />}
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
