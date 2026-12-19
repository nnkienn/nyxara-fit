import { useCameraPermissions } from "expo-camera";
import { randomUUID } from "expo-crypto";
import type { File } from "expo-file-system";
import { QuotaNotice } from "@/modules/home/components/home-settings";
import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Image, Linking, ScrollView, StyleSheet, View } from "react-native";
import { quotaExceeded, sendCoachFeedback, sendCoachMessage, type components, type FitTheme } from "@nyxara-fit/shared";
import { nativeApi, nativeError, onSessionClear } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { fitMascot, FitMascotActivity } from "@/modules/health/components/fit-mascot-activity";
import { JournalCamera } from "@/modules/journal/components/journal-camera";
import {
  analyzeMobileChatPhoto, ChatPhotoCard, type ChatPhotoEntry, type ChatPhotoKind,
} from "./chat-photo-card";

type Answer = components["schemas"]["CoachAnswer"];
type Suggestion = components["schemas"]["MealSuggestion"];
type Decision = { id: string; accept: boolean };
// nnkienn: giữ thêm bước tiến trình thật và thẻ ảnh inline (món ăn, nhãn, cân) cho từng lượt
type Turn = {
  id: string; question: string; decision?: Decision; progress?: string; partial?: string;
  answer?: Answer; photo?: ChatPhotoEntry; error?: string; limited?: boolean;
};

// nnkienn: giữ từng lượt chat coach, thử lại đúng tin nhắn và hoàn tác bữa/cân vừa tự ghi
export function useExerciseThread(exerciseId?: string, keepHistory = false) {
  const { t } = useLanguage();
  const [turns, setTurns] = useState<Turn[]>([]);
  const writing = useRef(false);
  const busy = turns.some(turn => !turn.answer && !turn.photo && !turn.error && !turn.limited)
    || turns.some(turn => turn.photo?.loading);

  // nnkienn: xoá sạch lịch sử hội thoại và bỏ khoá phiên cũ khi đổi hồ sơ hoặc rút đồng ý
  const clear = useCallback(() => {
    writing.current = false;
    setTurns([]);
  }, []);

  // nnkienn: 6e đính ảnh món/nhãn/cân vào luồng chat dùng chung và dựng thẻ xem trước trong bong bóng
  async function attachPhoto(kind: ChatPhotoKind, file: File) {
    const id = randomUUID();
    const label = kind === "meal" ? t.coach.photoMeal : kind === "label" ? t.coach.photoLabel : t.coach.photoScale;
    const entry: ChatPhotoEntry = { id, kind, loading: true };
    const turn: Turn = { id, question: label, photo: entry };
    setTurns(current => keepHistory ? [...current, turn] : [turn]);
    try {
      const result = await analyzeMobileChatPhoto(kind, file);
      setTurns(current => current.map(item => item.id === id ? {
        ...item,
        photo: { ...entry, loading: false, ...result },
      } : item));
    } catch (failure) {
      const limited = quotaExceeded(failure);
      const error = nativeError(failure, t);
      setTurns(current => current.map(item => item.id === id ? {
        ...item,
        photo: { ...entry, loading: false, limited, error: limited ? undefined : error },
      } : item));
    }
  }

  // nnkienn: khóa lượt gửi, hiển thị tiến trình thật theo công cụ và gắn phản hồi đúng lượt
  async function ask(question: string, retry?: Turn, decision?: Decision) {
    const message = question.trim();
    if (!message || writing.current) return;
    writing.current = true;
    const turn: Turn = { id: retry?.id ?? randomUUID(),
      question: message, decision: retry?.decision ?? decision };
    setTurns(current => retry !== undefined
      ? current.map(item => item.id === retry.id ? turn : item)
      : keepHistory ? [...current, turn] : [turn]);
    try {
      const answer = await sendCoachMessage(
        nativeApi,
        {
          message, exercise_id: exerciseId, operation_id: turn.id,
          decision_id: turn.decision?.id, accept: turn.decision?.accept,
        },
        partial => setTurns(current => current.map(item => item.id === turn.id ? { ...item, partial } : item)),
        progress => setTurns(current => current.map(item => item.id === turn.id ? { ...item, progress } : item)),
      );
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, answer } : item));
    } catch (failure) {
      const error = nativeError(failure, t);
      setTurns(current => current.map(item => item.id === turn.id ? { ...item, error, limited: quotaExceeded(failure) } : item));
    } finally {
      writing.current = false;
    }
  }

  return { turns, busy, ask, attachPhoto, clear };
}

type SharedCoachContextValue = ReturnType<typeof useExerciseThread> & {
  markReturnToCoach: () => void;
  consumeReturnToCoach: () => boolean;
  clearReturnToCoach: () => void;
};

const SharedCoachContext = createContext<SharedCoachContextValue | undefined>(undefined);

// nnkienn: dùng chung một đoạn chat cho mọi tab trên Expo và tự xoá khi đổi hồ sơ, đăng xuất hay rút đồng ý
export function CoachThreadProvider({ children }: { children: ReactNode }) {
  const thread = useExerciseThread(undefined, true);
  const { clear } = thread;
  const returnToCoach = useRef(false);

  const resetAll = useCallback(() => {
    returnToCoach.current = false;
    clear();
  }, [clear]);

  useEffect(() => onSessionClear(resetAll), [resetAll]);

  const markReturnToCoach = useCallback(() => { returnToCoach.current = true; }, []);
  const clearReturnToCoach = useCallback(() => { returnToCoach.current = false; }, []);
  const consumeReturnToCoach = useCallback(() => {
    if (!returnToCoach.current) return false;
    returnToCoach.current = false;
    return true;
  }, []);

  return <SharedCoachContext.Provider value={{
    ...thread, markReturnToCoach, consumeReturnToCoach, clearReturnToCoach,
  }}>{children}</SharedCoachContext.Provider>;
}

// nnkienn: lấy đoạn chat dùng chung giữa các tab và cờ quay lại chat sau khi chụp ảnh món
export function useSharedCoachThread() {
  const value = useContext(SharedCoachContext);
  if (!value) throw new Error("CoachThreadProvider is missing");
  return value;
}

// nnkienn: áp dụng token Fit cho hội thoại và giữ ô soạn tin ngoài vùng cuộn
const createChatStyles = (theme: FitTheme) => StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.background },
  transcript: { gap: 12, padding: 12 },
  turn: { gap: 8 },
  incoming: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  stack: { flexShrink: 1, maxWidth: "88%", gap: 6 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.accent },
  message: { flexShrink: 1, maxWidth: "88%", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 17,
    borderBottomLeftRadius: 5, backgroundColor: theme.surface, gap: 6 },
  outgoing: { alignSelf: "flex-end", borderBottomLeftRadius: 17, borderBottomRightRadius: 5, backgroundColor: theme.primary },
  outgoingText: { color: theme.primaryText },
  error: { backgroundColor: theme.dangerSurface },
  composer: { padding: 8, backgroundColor: theme.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder },
  field: { flexDirection: "row", alignItems: "flex-end", gap: 4, paddingLeft: 4, paddingRight: 4, paddingVertical: 3,
    borderRadius: 24, backgroundColor: theme.raised },
  // nnkienn: nút chụp món cạnh ô nhập đạt vùng chạm ≥44 pt
  camera: { width: 44, height: 44, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center",
    borderRadius: 22, backgroundColor: "transparent" },
  input: { flex: 1, minHeight: 44, maxHeight: 96, paddingVertical: 10, paddingHorizontal: 4, borderWidth: 0,
    borderRadius: 0, backgroundColor: "transparent", fontSize: 16 },
  send: { width: 40, height: 40, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, marginBottom: 2 },
  sendIdle: { backgroundColor: "transparent" },
  retry: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  // nnkienn: danh sách món gọn dưới bong bóng chat trên Expo
  meals: { alignSelf: "stretch", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, gap: 6 },
  mealItem: { gap: 2 },
  mealDivider: { paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder },
  mealRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  mealName: { fontWeight: "600", color: theme.text, flexShrink: 1 },
  mealKcal: { fontWeight: "600", color: theme.primaryStrong },
  // nnkienn: 6a/6c gợi ý câu hỏi nhanh và trả lời nhanh đạt vùng chạm ≥44 pt và gọn khi chữ lớn
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 2 },
  suggestionChip: {
    minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 22,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
    justifyContent: "center",
  },
  suggestionText: { color: theme.text, fontSize: 14, fontWeight: "600" },
});

// nnkienn: hiển thị danh sách món backend nhận diện dưới bong bóng chat, không tự tính số
function MealSuggestions({ suggestions }: { suggestions?: Suggestion[] }) {
  const styles = useFitStyles();
  const ui = useThemeStyle(createChatStyles);
  const { t } = useLanguage();
  if (!suggestions?.length) return null;
  return <View style={ui.meals} accessibilityLabel={t.coach.mealSuggestions}>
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
      return <View key={`${item.food_id ?? item.name}-${index}`}
        style={[ui.mealItem, index > 0 ? ui.mealDivider : undefined]}>
        <View style={ui.mealRow}>
          <Text style={[styles.body, ui.mealName]}>{label}{amount ? ` · ${amount}` : ""}</Text>
          <Text style={item.calories != null ? [styles.body, ui.mealKcal] : styles.muted}>
            {status}
          </Text>
        </View>
        {closest && <Text style={styles.muted}>{closest}</Text>}
      </View>;
    })}
  </View>;
}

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

// nnkienn: lưu đánh giá theo mã câu trả lời, chỉ đính kèm câu hỏi khi chủ động chọn
function AnswerFeedback({ callId, question }: { callId: string; question: string }) {
  const { t } = useLanguage();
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
      setVote(await sendCoachFeedback(nativeApi, callId, feedback, share ? question : undefined));
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setSending(false);
    }
  }

  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  return <View style={{ alignItems: "flex-start", gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", padding: 2, borderRadius: 999,
      backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
      {/* nnkienn: 6a đảm bảo nút đánh giá 👍/👎 trên Expo đạt vùng chạm tối thiểu 44×44 pt */}
      {(["up", "down"] as const).map(value => {
        const selected = vote?.feedback === value;
        return <ButtonSurface key={value} accessibilityLabel={copy[value]}
          accessibilityState={{ selected }} disabled={sending}
          style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center",
            borderRadius: 999, backgroundColor: selected ? theme.accent : "transparent" }}
          onPress={() => rate(value, value === "down" && shared)}>
          <Icon name="thumbUp" size={18} color={selected ? theme.primaryStrong : theme.muted}
            style={value === "down" ? { transform: [{ rotate: "180deg" }] } : undefined} />
        </ButtonSurface>;
      })}
    </View>
    {vote?.feedback === "down" && <ButtonSurface accessibilityRole="checkbox"
      accessibilityState={{ checked: shared }} disabled={sending} style={{ minHeight: 44, justifyContent: "center" }}
      onPress={() => rate("down", !shared)}>
      <Text style={styles.body}>{shared ? "☑ " : "☐ "}{copy.share}</Text>
    </ButtonSurface>}
    {error ? <Notice text={error} alert /> : vote && <Text accessibilityLiveRegion="polite" style={styles.muted}>{copy.thanks}</Text>}
  </View>;
}

// nnkienn: xác nhận đề xuất, hoàn tác cân và mở Nhật ký khi còn món chưa đủ thông tin
function AnswerActions({ answer, decide, busy }: {
  answer: Answer; decide: (label: string, decision: Decision) => void; busy: boolean;
}) {
  const { t } = useLanguage();
  const id = answer.confirmation_id;
  const needsJournal = answer.review_destination === "journal"
    && !!answer.suggestions?.some(item => item.calories == null);
  if (id) return <>
    <Button title={t.coach.confirmAction} disabled={busy}
      onPress={() => decide(t.coach.confirmAction, { id, accept: true })} />
    <Button title={t.coach.cancelAction} variant="secondary" disabled={busy}
      onPress={() => decide(t.coach.cancelAction, { id, accept: false })} />
    {needsJournal && <Button variant="secondary" title={t.coach.openJournal}
      onPress={() => router.push("/journal")} />}
  </>;
  const undo = answer.undo_id;
  if (undo) return <Button title={t.coach.undoWeight} variant="secondary" disabled={busy}
    onPress={() => decide(t.coach.undoWeight, { id: undo, accept: true })} />;
  if (answer.review_destination === "workout") {
    return <Button variant="secondary" title={t.coach.openWorkout} onPress={() => router.push("/workout")} />;
  }
  if (answer.review_destination === "journal") {
    return <Button variant="secondary" title={t.coach.openJournal} onPress={() => router.push("/journal")} />;
  }
  return null;
}

// nnkienn: chat coach gắn với bài đang xem trên trang hướng dẫn
export function ExerciseQuestions({ exerciseId }: { exerciseId?: string }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { turns, busy, ask } = useExerciseThread(exerciseId);
  const [question, setQuestion] = useState("");
  const latest = turns.at(-1);

  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.header}>{exerciseId ? t.guide.askThis : t.guide.ask}</Text>
    {busy && <View style={styles.row} accessibilityLiveRegion="polite">
      <FitMascotActivity compact /><Text style={styles.muted}>{latest?.partial ?? latest?.progress ?? t.coach.thinking}</Text>
    </View>}
    <Text style={styles.body}>{t.guide.question}</Text>
    <TextInput accessibilityLabel={t.guide.question} style={styles.input} value={question}
      onChangeText={setQuestion} maxLength={400} editable={!busy} />
    <Button title={busy ? t.loading : t.guide.sendQuestion} disabled={busy || !question.trim()} onPress={() => ask(question)} />
    {latest?.limited ? <QuotaNotice /> : latest?.error && <Notice text={latest.error} alert />}
    {latest?.answer && <>
      <Notice text={latest.answer.message} alert={latest.answer.status === "urgent"} />
      <MealSuggestions suggestions={latest.answer.suggestions} />
      <ExerciseSources exerciseId={exerciseId} sources={latest.answer.sources} />
      {latest.answer.call_id && <AnswerFeedback key={latest.answer.call_id} callId={latest.answer.call_id} question={latest.question} />}
      <AnswerActions answer={latest.answer} busy={busy} decide={(label, decision) => ask(label, undefined, decision)} />
    </>}
  </View>;
}

// nnkienn: hiển thị cuộc trò chuyện dùng chung, gợi ý nhanh, thẻ ảnh inline và nút chụp món
export function ExerciseChat({ thread, onCaptureMeal, suggestions }: {
  thread: ReturnType<typeof useExerciseThread>; onCaptureMeal?: () => void; suggestions?: readonly string[];
}) {
  const styles = useFitStyles();
  const ui = useThemeStyle(createChatStyles);
  const { theme } = useFitAppearance();
  const { t } = useLanguage();
  const { turns, busy, ask, attachPhoto } = thread;
  const [draft, setDraft] = useState("");
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [cameraKind, setCameraKind] = useState<ChatPhotoKind>();
  const [permission, requestPermission] = useCameraPermissions();
  const [askConfirmation, dialog] = useConfirmDialog();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  // nnkienn: xin quyền camera kèm giải thích trước khi mở JournalCamera ngay trong khung chat
  async function startCamera(kind: ChatPhotoKind) {
    setPhotoMenuOpen(false);
    if (!permission?.granted) {
      const explain = await askConfirmation({
        title: t.journal.mealPhotoHint,
        cancelLabel: t.journal.cancel,
        actionLabel: t.journal.takePhoto,
      });
      if (explain !== "confirmed") return;
      const access = await requestPermission();
      if (!access.granted) {
        if (!access.canAskAgain) {
          const openSettings = await askConfirmation({
            title: t.journal.photoDenied,
            cancelLabel: t.journal.cancel,
            actionLabel: t.journal.openCameraSettings,
          });
          if (openSettings === "confirmed") await Linking.openSettings();
        }
        return;
      }
    }
    setCameraKind(kind);
  }

  // nnkienn: gửi tin bằng nút hoặc bàn phím mà không làm mất bản nháp lúc đang chờ
  function send() {
    if (busy || !draft.trim()) return;
    void ask(draft);
    setDraft("");
  }

  return <View style={ui.root}>
    {dialog}
    {cameraKind ? <View style={{ padding: 12 }}>
      <JournalCamera disabled={busy} onClose={() => setCameraKind(undefined)}
        onCapture={async file => {
          const kind = cameraKind;
          setCameraKind(undefined);
          await attachPhoto(kind, file);
        }} />
    </View> : <ScrollView ref={list} contentContainerStyle={ui.transcript} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
      <View style={ui.incoming}>
        <Image source={fitMascot} style={ui.avatar} accessible={false} />
        <View style={ui.message}><Text style={styles.body}>{t.coach.askHint}</Text></View>
      </View>
      {/* nnkienn: 6a gợi ý câu hỏi nhanh theo màn khi đoạn chat đang trống */}
      {!turns.length && !!suggestions?.length && <View style={ui.suggestions}>
        {suggestions.map(question => <ButtonSurface key={question} disabled={busy}
          accessibilityLabel={question} style={ui.suggestionChip}
          pressedStyle={{ backgroundColor: theme.soft }} onPress={() => void ask(question)}>
          <Text style={ui.suggestionText}>{question}</Text>
        </ButtonSurface>)}
      </View>}
      {turns.map((turn, index) => <View key={turn.id} style={ui.turn}>
        <View style={[ui.message, ui.outgoing]}>
          <Text style={[styles.body, ui.outgoingText]} accessibilityLabel={`${t.coach.you}. ${turn.question}`}>{turn.question}</Text>
        </View>
        <View style={ui.incoming}>
          <Image source={fitMascot} style={ui.avatar} accessible={false} />
          {turn.photo ? <View style={ui.stack}><ChatPhotoCard entry={turn.photo} /></View>
          : turn.answer ? <View style={ui.stack}>
            <View style={[ui.message, { maxWidth: "100%" }]}>
              <Text accessibilityRole={turn.answer.status === "urgent" ? "alert" : undefined}
                accessibilityLiveRegion={turn.answer.status === "urgent" ? "assertive" : "polite"}
                style={styles.body}>{turn.answer.message}</Text>
              <ExerciseSources sources={turn.answer.sources} />
            </View>
            <MealSuggestions suggestions={turn.answer.suggestions} />
            {!turns.some(item => item.answer && item.decision?.id &&
              (item.decision.id === turn.answer?.confirmation_id || item.decision.id === turn.answer?.undo_id)) &&
              <AnswerActions answer={turn.answer} busy={busy} decide={(label, decision) => ask(label, undefined, decision)} /> }
            {turn.answer.call_id && <AnswerFeedback callId={turn.answer.call_id} question={turn.question} />}
            {/* nnkienn: 6c gợi ý trả lời nhanh do backend chọn theo trạng thái cho lượt mới nhất */}
            {index === turns.length - 1 && !busy && !!turn.answer.suggested_replies?.length && (
              <View style={ui.suggestions}>
                {turn.answer.suggested_replies.map(reply => <ButtonSurface key={reply} disabled={busy}
                  accessibilityLabel={reply} style={ui.suggestionChip}
                  pressedStyle={{ backgroundColor: theme.soft }} onPress={() => void ask(reply)}>
                  <Text style={ui.suggestionText}>{reply}</Text>
                </ButtonSurface>)}
              </View>
            )}
          </View> : turn.limited ? <View style={ui.message}><QuotaNotice /></View> : turn.error ? <View style={[ui.message, ui.error]}>
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive"
              style={[styles.body, styles.dangerText]}>{turn.error}</Text>
            <ButtonSurface style={ui.retry} disabled={busy} onPress={() => ask(turn.question, turn)}>
              <Text style={styles.dangerText}>{t.retry}</Text>
            </ButtonSurface>
          </View> : <View style={ui.message}>
            <Text style={styles.muted}>{turn.partial ?? turn.progress ?? t.coach.thinking}</Text>
          </View>}
        </View>
      </View>)}
    </ScrollView>}
    <View style={ui.composer} accessibilityState={{ busy }}>
      {/* nnkienn: 6e thanh chọn chụp món, nhãn dinh dưỡng hoặc mặt cân ngay trong khung chat */}
      {photoMenuOpen && <View style={[ui.suggestions, { paddingBottom: 8 }]}>
        {([
          ["meal", t.coach.photoMeal],
          ["label", t.coach.photoLabel],
          ["scale", t.coach.photoScale],
        ] as const).map(([kind, label]) => (
          <ButtonSurface key={kind} disabled={busy} accessibilityLabel={label} style={ui.suggestionChip}
            pressedStyle={{ backgroundColor: theme.soft }} onPress={() => void startCamera(kind)}>
            <Text style={ui.suggestionText}>{label}</Text>
          </ButtonSurface>
        ))}
        {onCaptureMeal && <ButtonSurface disabled={busy} accessibilityLabel={t.coach.openJournal}
          style={ui.suggestionChip} pressedStyle={{ backgroundColor: theme.soft }}
          onPress={() => { setPhotoMenuOpen(false); onCaptureMeal(); }}>
          <Text style={ui.suggestionText}>{t.coach.openJournal}</Text>
        </ButtonSurface>}
      </View>}
      <View style={ui.field}>
        {/* nnkienn: 6e mở thanh chụp ảnh ngay trong khung chat (vùng chạm ≥44 pt) */}
        <ButtonSurface accessibilityLabel={t.journal.captureMeal}
          accessibilityHint={t.journal.mealPhotoHint} style={ui.camera}
          pressedStyle={{ backgroundColor: theme.soft }} disabled={busy}
          onPress={() => setPhotoMenuOpen(value => !value)}>
          <Icon name="camera" size={20} color={busy ? theme.muted : theme.primaryStrong} />
        </ButtonSurface>
        <TextInput accessibilityLabel={t.guide.question} style={[styles.input, ui.input]}
          placeholder={t.coach.chatPlaceholder} placeholderTextColor={theme.muted} value={draft} onChangeText={setDraft}
          maxLength={400} multiline submitBehavior="submit" returnKeyType="send" onSubmitEditing={send} />
        <ButtonSurface accessibilityLabel={t.guide.sendQuestion}
          style={[ui.send, draft.trim() && !busy ? styles.primary : ui.sendIdle]}
          pressedStyle={styles.primaryPressed} disabled={busy || !draft.trim()} onPress={send}>
          <Icon name="up" size={18} color={draft.trim() && !busy ? theme.primaryText : theme.muted}
            style={{ transform: [{ rotate: "45deg" }] }} />
        </ButtonSurface>
      </View>
    </View>
  </View>;
}
