import { QuotaNotice } from "@/modules/home/components/home-settings";
import { quotaExceeded } from "@/modules/journal/services/quota";
import { router } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Image, ScrollView, StyleSheet, View } from "react-native";
import { apiData, type components, type FitTheme } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { fitMascot, FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";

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

// nnkienn: giữ từng lượt chat coach, thử lại đúng tin nhắn và hoàn tác bữa/cân vừa tự ghi
export function useExerciseThread(exerciseId?: string, keepHistory = false) {
  const { t } = useLanguage();
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(0);
  const writing = useRef(false);
  const busy = turns.some(turn => !turn.answer && !turn.error);

  // nnkienn: khóa lượt gửi và gắn phản hồi vào đúng lượt hỏi
  async function ask(question: string, retryId?: number) {
    const message = question.trim();
    if (!message || writing.current) return;
    writing.current = true;
    const turn = { id: retryId ?? ++nextId.current, question: message };
    setTurns(current => retryId !== undefined
      ? current.map(item => item.id === retryId ? turn : item)
      : keepHistory ? [...current, turn] : [turn]);
    try {
      const answer = apiData(await nativeApi.POST("/coach/messages", {
        body: { message, exercise_id: exerciseId, history: chatHistory(turns.filter(item => item.id !== retryId)) },
      }));
      setTurns(current => current.map(item => item.id === turn.id ? { ...turn, answer } : item));
    } catch (failure) {
      const error = nativeError(failure, t);
      setTurns(current => current.map(item => item.id === turn.id ? { ...turn, error, limited: quotaExceeded(failure) } : item));
    } finally {
      writing.current = false;
    }
  }

  // nnkienn: xóa bữa, số cân hoặc lần uống nước của lượt này bằng API Nhật ký sẵn có
  async function undo(turn: Turn) {
    const answer = turn.answer!;
    try {
      if (answer.meal) apiData(await nativeApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id: answer.meal.id } } }));
      if (answer.saved_weight) apiData(await nativeApi.DELETE("/weight-logs/{day}", { params: { path: { day: answer.saved_weight.day } } }));
      if (answer.saved_water) apiData(await nativeApi.DELETE("/water-logs/{entry_id}", { params: { path: { entry_id: answer.saved_water.id } } }));
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, undone: true } : item));
    } catch (failure) {
      const undoError = nativeError(failure, t);
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, undoError } : item));
    }
  }

  return { turns, busy, ask, undo };
}

// nnkienn: áp dụng token Fit cho hội thoại và giữ ô soạn tin ngoài vùng cuộn
const createChatStyles = (theme: FitTheme) => StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.background },
  transcript: { gap: 12, padding: 12 },
  turn: { gap: 8 },
  incoming: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.accent },
  message: { flexShrink: 1, maxWidth: "88%", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 17,
    borderBottomLeftRadius: 5, backgroundColor: theme.surface, gap: 6 },
  outgoing: { alignSelf: "flex-end", borderBottomLeftRadius: 17, borderBottomRightRadius: 5, backgroundColor: theme.primary },
  outgoingText: { color: theme.primaryText },
  error: { backgroundColor: theme.dangerSurface },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, backgroundColor: theme.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder },
  input: { flex: 1, minHeight: 44, maxHeight: 96, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.raised },
  send: { width: theme.buttonIconSize, height: theme.buttonIconSize, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  retry: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
});

// nnkienn: dẫn nguồn cho từng lượt trả lời, giữ link mở bài tập
function ExerciseSources({ sources, exerciseId }: { sources: Answer["sources"]; exerciseId?: string }) {
  const styles = useFitStyles();
  return sources?.map(source => <View style={styles.row} key={source.id}>
    {source.exercise_id === exerciseId
      ? <Text style={styles.header}>{source.title}</Text>
      : <ButtonSurface accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: source.exercise_id } })}>
          <Text style={styles.link}>{source.title}</Text>
        </ButtonSurface>}
    <Text style={styles.body}>{source.text}</Text>
  </View>);
}

// nnkienn: nút Hoàn tác cho bữa/cân đã tự ghi; việc cần xác nhận thì mở đúng màn
function AnswerActions({ turn, undo }: { turn: Turn; undo: (turn: Turn) => void }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const answer = turn.answer!;
  if (turn.undone) return <Text style={styles.muted}>{t.coach.undone}</Text>;
  return <>
    {turn.undoError && <Text accessibilityRole="alert" style={styles.dangerText}>{turn.undoError}</Text>}
    {(answer.meal || answer.saved_weight || answer.saved_water) && <Button title={t.journal.undo} variant="secondary" onPress={() => undo(turn)} />}
    {answer.status === "review" && <Button variant="secondary"
      title={answer.pain ? t.coach.openWorkout : t.coach.openJournal}
      onPress={() => router.push(answer.pain ? "/workout" : "/journal")} />}
  </>;
}

// nnkienn: chat coach gắn với bài đang xem trên trang hướng dẫn
export function ExerciseQuestions({ exerciseId }: { exerciseId?: string }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { turns, busy, ask, undo } = useExerciseThread(exerciseId);
  const [question, setQuestion] = useState("");
  const latest = turns.at(-1);

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.header}>{exerciseId ? t.guide.askThis : t.guide.ask}</Text>
    {busy && <View style={styles.row} accessibilityLiveRegion="polite">
      <FitMascotActivity compact /><Text style={styles.muted}>{t.coach.thinking}</Text>
    </View>}
    <Text style={styles.body}>{t.guide.question}</Text>
    <TextInput accessibilityLabel={t.guide.question} style={styles.input} value={question}
      onChangeText={setQuestion} maxLength={400} editable={!busy} />
    <Button title={busy ? t.loading : t.guide.sendQuestion} disabled={busy || !question.trim()} onPress={() => ask(question)} />
    {latest?.limited ? <QuotaNotice /> : latest?.error && <Notice text={latest.error} alert />}
    {latest?.answer && <>
      <Notice text={latest.answer.message} alert={latest.answer.status === "urgent"} />
      <ExerciseSources exerciseId={exerciseId} sources={latest.answer.sources} />
      <AnswerActions turn={latest} undo={undo} />
    </>}
  </View>;
}

// nnkienn: hiển thị cuộc trò chuyện và cuộn tới tin mới trong popup
export function ExerciseChat({ thread }: { thread: ReturnType<typeof useExerciseThread> }) {
  const styles = useFitStyles();
  const ui = useThemeStyle(createChatStyles);
  const { theme } = useFitAppearance();
  const { t } = useLanguage();
  const { turns, busy, ask, undo } = thread;
  const [draft, setDraft] = useState("");
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  // nnkienn: gửi tin bằng nút hoặc bàn phím mà không làm mất bản nháp lúc đang chờ
  function send() {
    if (busy || !draft.trim()) return;
    void ask(draft);
    setDraft("");
  }

  return <View style={ui.root}>
    <ScrollView ref={list} contentContainerStyle={ui.transcript} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
      <View style={ui.incoming}>
        <Image source={fitMascot} style={ui.avatar} accessible={false} />
        <View style={ui.message}><Text style={styles.body}>{t.coach.askHint}</Text></View>
      </View>
      {turns.map(turn => <View key={turn.id} style={ui.turn}>
        <View style={[ui.message, ui.outgoing]}>
          <Text style={[styles.body, ui.outgoingText]} accessibilityLabel={`${t.coach.you}. ${turn.question}`}>{turn.question}</Text>
        </View>
        <View style={ui.incoming}>
          <Image source={fitMascot} style={ui.avatar} accessible={false} />
          {turn.answer ? <View style={ui.message}>
            <Text accessibilityRole={turn.answer.status === "urgent" ? "alert" : undefined}
              accessibilityLiveRegion={turn.answer.status === "urgent" ? "assertive" : "polite"}
              style={styles.body}>{turn.answer.message}</Text>
            <ExerciseSources sources={turn.answer.sources} />
            <AnswerActions turn={turn} undo={undo} />
          </View> : turn.limited ? <View style={ui.message}><QuotaNotice /></View> : turn.error ? <View style={[ui.message, ui.error]}>
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive"
              style={[styles.body, styles.dangerText]}>{turn.error}</Text>
            <ButtonSurface style={ui.retry} disabled={busy} onPress={() => ask(turn.question, turn.id)}>
              <Text style={styles.dangerText}>{t.retry}</Text>
            </ButtonSurface>
          </View> : <View style={ui.message}>
            <Text accessibilityLiveRegion="polite" style={styles.muted}>{t.coach.thinking}</Text>
          </View>}
        </View>
      </View>)}
    </ScrollView>
    <View style={ui.composer} accessibilityState={{ busy }}>
      <TextInput accessibilityLabel={t.guide.question} style={[styles.input, ui.input]}
        placeholder={t.coach.chatPlaceholder} value={draft} onChangeText={setDraft}
        maxLength={400} multiline submitBehavior="submit" returnKeyType="send" onSubmitEditing={send} />
      <ButtonSurface accessibilityLabel={t.guide.sendQuestion} style={[styles.primary, ui.send]}
        pressedStyle={styles.primaryPressed} disabled={busy || !draft.trim()} onPress={send}>
        <Icon name="back" color={theme.primaryText} style={{ transform: [{ rotate: "90deg" }] }} />
      </ButtonSurface>
    </View>
  </View>;
}
