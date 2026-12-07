import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange, type components, type PlanChange } from "@nyxara-fit/shared";
import { useFitAppearance } from "@/components/ui/appearance";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { ChangeOptions } from "./change-options";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];

// nnkienn: chỉnh ngày hoặc vị trí bài trong lộ trình của phiên đang đăng nhập
export function WeekPlan({ plan, profileId, onChange }: {
  plan: Plan; profileId: string; onChange: (plan: Plan | null) => void;
}) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const { t, locale } = useLanguage();
  const copy = t.planEdit;
  const [openSession, setOpenSession] = useState<string>();
  const [change, setChange] = useState<PlanChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);

  // nnkienn: làm mới lộ trình cũ mà không thử ghi lại lựa chọn từ bản xem cũ
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (failure instanceof FitApiError && (failure.status === 404 || failure.status === 409)) {
        setChange(undefined);
        try {
          onChange(apiData(await nativeApi.GET("/plans/{profile_id}", {
            params: { path: { profile_id: profileId } },
          })));
          setError(nativeError(failure, { error: copy.changed, sessionExpired: t.sessionExpired }));
        } catch (refreshError) {
          setError(nativeError(refreshError, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
        }
      } else {
        setError(nativeError(failure, t));
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // nnkienn: lấy ngày còn trống hoặc bài được duyệt cho vị trí đã chọn
  function preview(session: Session, position?: number) {
    void run(async () => setChange(await previewPlanChange(nativeApi, profileId, plan, session, locale, position)));
  }

  // nnkienn: dùng toàn bộ lộ trình mới để đồng bộ cả thẻ buổi hôm nay
  function confirm(value: string) {
    if (!change) return;
    void run(async () => {
      onChange(await savePlanChange(nativeApi, change, value));
      setNotice(change.position === undefined ? copy.moved : copy.replaced);
      setChange(undefined);
    });
  }

  return <View style={styles.panel} accessibilityState={{ busy }}>
    <Text accessibilityRole="header" style={styles.header}>{t.plan.title}</Text>
    <Text style={styles.muted}>{t.plan.from} {formatPlanDate(plan.week_start, locale)}</Text>
    {error ? <Notice text={error} alert /> : null}
    {notice ? <Notice text={notice} /> : null}
    {busy && <Notice text={t.loading} />}
    {change ? <ChangeOptions busy={busy} options={change.options}
      label={change.position === undefined ? copy.chooseDay : copy.chooseExercise}
      empty={change.position === undefined ? copy.noDays : copy.noExercises}
      onConfirm={confirm} onCancel={() => setChange(undefined)} />
      : plan.sessions.map(session => <View style={styles.divider} key={session.id}>
        <ButtonSurface accessibilityState={{ expanded: openSession === session.id }}
          onPress={() => setOpenSession(openSession === session.id ? undefined : session.id)}
          style={{ minHeight: theme.buttonHeight, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8 }}>
          <Text style={[styles.header, { flexShrink: 1 }]}>{t.plan.session} {formatPlanDate(session.day, locale)}</Text>
          <Text accessible={false} style={styles.link}>{openSession === session.id ? "−" : "+"}</Text>
        </ButtonSurface>
        {openSession === session.id && <View style={styles.row}>
          <Button title={copy.move} variant="secondary" disabled={busy} onPress={() => preview(session)} />
          {session.items.map(item => {
            const exerciseId = item.exercise_id;
            return <View key={item.position} style={styles.divider}>
              <Text style={[styles.muted, { color: theme.primaryStrong }]}>{t.plan.patterns[item.pattern]}</Text>
              {exerciseId && <Pressable accessibilityRole="link"
                onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId } })}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={styles.link}>{item.name_vi}</Text>
              </Pressable>}
              <Text style={styles.body}>{item.explanation}</Text>
              <Button title={copy.replace} variant="secondary" disabled={busy} onPress={() => preview(session, item.position)} />
            </View>;
          })}
        </View>}
      </View>)}
  </View>;
}
