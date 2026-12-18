import { useLanguage } from "@/components/localization/language";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { Image, Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import { useExerciseHistory } from "@/modules/workout/hooks/use-session-tools";
import { apiData, exerciseGuideCopy, FitApiError, formatPlanDate, resultLabel, type components } from "@nyxara-fit/shared";
import { useFitAppearance } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError } from "@/client/api";
import { ExerciseQuestions } from "../components/exercise-questions";
import { Button, ButtonSurface, Icon, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { parseStringParam } from "@/components/navigation/route-param";
import { RouteUnavailable } from "@/components/navigation/route-unavailable";

type Guide = components["schemas"]["ExerciseDetail"];

// nnkienn: chỉ tải hướng dẫn khi Expo Router trả một định danh hợp lệ
export default function Detail() {
  const exerciseId = parseStringParam(useLocalSearchParams().exerciseId);
  return exerciseId ? <ExerciseDetail key={exerciseId} exerciseId={exerciseId} /> : <RouteUnavailable />;
}

// nnkienn: hướng dẫn bài có ảnh và tùy chọn mở video đã duyệt
function ExerciseDetail({ exerciseId }: { exerciseId: string }) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const { t, easy, locale } = useLanguage();
  const navigation = useNavigation();
  const { top } = useSafeAreaInsets();
  const [guide, setGuide] = useState<Guide>();
  const history = useExerciseHistory(nativeApi, exerciseId);
  const { data, open } = history;
  const record = open && data ? data.personal_record : guide?.personal_record;
  const copy = t.workout;
  const number = new Intl.NumberFormat(locale);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [simpleMode, setSimpleMode] = useState(false);
  const estimate = simpleMode ? easy.workout.estimate : copy.metrics.estimated_1rm;
  useEffect(() => {
    let active = true;
    Promise.all([
      nativeApi.GET("/profiles/me"),
      nativeApi.GET("/exercises/{exercise_id}", { params: { path: { exercise_id: exerciseId } } }),
    ]).then(([profile, result]) => {
      if (!active) return;
      setSimpleMode(apiData(profile).ui_mode === "simple");
      setGuide(apiData(result));
    })
      .catch((failure: unknown) => {
        if (!active) return;
        if (failure instanceof FitApiError && failure.status === 404) setNotFound(true);
        else setError(nativeError(failure, t));
      });
    return () => { active = false; };
  }, [exerciseId]);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !simpleMode, gestureEnabled: !simpleMode });
  }, [navigation, simpleMode]);

  const body = simpleMode ? styles.simpleBody : styles.body;
  const localizedGuide = guide && exerciseGuideCopy(locale, guide);

  // nnkienn: chỉ mở liên kết theo thao tác của người dùng, không nhúng video
  async function openLink(url: string) {
    try { await Linking.openURL(url); } catch { setError(t.error); }
  }

  if (notFound) return <RouteUnavailable />;
  if (simpleMode) {
    return <Screen>
      {error ? <Notice text={error} alert /> : null}
      {!guide && !error && <Notice text={t.loading} />}
      {guide && localizedGuide && apiUrl && <View style={[styles.panel, { marginTop: top }]}>
        <Text accessibilityRole="header" style={styles.title}>{localizedGuide.name}</Text>
        {record && <Text style={body}>{copy.personalRecord} · {resultLabel(t, number, record)} · {formatPlanDate(record.day, locale)}</Text>}
        <Button variant="secondary" large title={open ? t.guide.steps : copy.progressTitle} onPress={() => history.setOpen(!open)} />
        {open ? <>
          <Text accessibilityRole="header" style={styles.title}>{copy.progressPeriod}</Text>
          {history.error ? <Notice text={t.error} alert large /> : !data ? <Text style={body}>{t.loading}</Text>
            : !data.points.length ? <Text style={body}>{copy.progressEmpty}</Text> : <>
            <Text style={body}>{data.metric === "estimated_1rm" ? estimate : copy.metrics[data.metric]}</Text>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Svg viewBox="0 0 320 120" width="100%" height={140}>
                {[10, 60, 110].map(y => <Line key={y} x1={10} y1={y} x2={310} y2={y} stroke={theme.text} opacity={0.18} />)}
                <Polyline points={history.line} fill="none" stroke={theme.primaryStrong} strokeWidth={3} strokeLinejoin="round" />
                {history.dots.map(({ x, y }, i) => <Circle key={i} cx={x} cy={y} r={4} fill={theme.primaryStrong} />)}
              </Svg>
            </View>
            {data.metric === "estimated_1rm" && <Text style={body}>{easy.workout.estimateNote}</Text>}
            <Text style={body}>{copy.progressDay} · {copy.progressBest}</Text>
            {data.points.map(point => <Text key={point.day} style={body}>
              {formatPlanDate(point.day, locale)} · {resultLabel(t, number, point)}
              {point.estimated_1rm != null && " · " + estimate + " " + number.format(point.estimated_1rm)}
            </Text>)}
          </>}
        </> : <>
          <Image
            accessible accessibilityLabel={`${t.guide.illustration} ${localizedGuide.name}`}
            source={{ uri: apiUrl + guide.image_url }}
            resizeMode="contain"
            style={{ width: "100%", height: 270, borderRadius: theme.radius, backgroundColor: theme.background }}
          />
          {guide.image_credit && <View style={styles.row}>
            <ButtonSurface accessibilityRole="link" style={{ minHeight: theme.buttonLargeHeight, justifyContent: "center" }} onPress={() => { if (guide.image_credit) void openLink(guide.image_credit.source); }}>
              <Text style={styles.simpleBody}>{guide.image_credit.author}</Text>
            </ButtonSurface>
            <ButtonSurface accessibilityRole="link" style={{ minHeight: theme.buttonLargeHeight, justifyContent: "center" }} onPress={() => { if (guide.image_credit) void openLink(guide.image_credit.license_url); }}>
              <Text style={styles.simpleBody}>{t.guide.license}</Text>
            </ButtonSurface>
          </View>}
          <Text accessibilityRole="header" style={styles.title}>{t.guide.steps}</Text>
          {localizedGuide.steps.map((step, index) => <Text key={index} style={styles.simpleBody}>{index + 1}. {step}</Text>)}
          <View style={[styles.notice, styles.row]}>
            <Text accessibilityRole="header" style={styles.title}>{t.guide.mistake}</Text>
            <Text style={styles.simpleBody}>{localizedGuide.common_mistake}</Text>
          </View>
        </>}
        <Button title={t.back} large variant="secondary" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/");
        }} />
      </View>}
      <Text style={styles.simpleBody}>{t.medicalNote}</Text>
    </Screen>;
  }

  return <Screen>
    {error ? <Notice text={error} alert /> : null}
    {!guide && !error && <Notice text={t.loading} />}
    {guide && localizedGuide && apiUrl && <View style={{ gap: 14 }}>
      <View style={[styles.panel, { gap: 12 }]}>
        <View style={{ padding: 10, borderRadius: 18, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border }}>
          <Image
            accessible accessibilityLabel={`${t.guide.illustration} ${localizedGuide.name}`}
            source={{ uri: apiUrl + guide.image_url }}
            resizeMode="contain"
            style={{ width: "100%", height: 240, borderRadius: 12 }}
          />
        </View>
        {guide.image_credit && <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <ButtonSurface accessibilityRole="link" style={{ minHeight: 36, justifyContent: "center" }}
            onPress={() => { if (guide.image_credit) void openLink(guide.image_credit.source); }}>
            <Text style={[styles.muted, { fontSize: 12.5, textDecorationLine: "underline" }]}>{guide.image_credit.author}</Text>
          </ButtonSurface>
          <ButtonSurface accessibilityRole="link" style={{ minHeight: 36, justifyContent: "center" }}
            onPress={() => { if (guide.image_credit) void openLink(guide.image_credit.license_url); }}>
            <Text style={[styles.muted, { fontSize: 12.5, textDecorationLine: "underline" }]}>{t.guide.license}</Text>
          </ButtonSurface>
        </View>}
        {guide.video_url && <Button leadingIcon="play" title={t.guide.video}
          onPress={() => { if (guide.video_url) void openLink(guide.video_url); }} />}
      </View>

      <View style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={styles.title}>{localizedGuide.name}</Text>
        {record && <View style={{
          alignSelf: "flex-start", flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6,
          paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
          backgroundColor: theme.streakSurface, borderWidth: 1, borderColor: theme.accentOutline,
        }}>
          <Icon name="flame" size={15} color={theme.primaryStrong} />
          <Text style={{ color: theme.streak, fontSize: 13.5, fontWeight: "700" }}>{copy.personalRecord}</Text>
          <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
            {resultLabel(t, number, record)}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>· {formatPlanDate(record.day, locale)}</Text>
        </View>}

        <View accessibilityRole="tablist" style={{
          flexDirection: "row", gap: 4, padding: 4, borderRadius: 999,
          backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
        }}>
          <ButtonSurface accessibilityRole="tab" accessibilityState={{ selected: !open }}
            onPress={() => history.setOpen(false)}
            style={{
              flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 44, borderRadius: 999, backgroundColor: !open ? theme.accent : "transparent",
            }}>
            <Icon name="workout" size={16} color={!open ? theme.accentText : theme.muted} />
            <Text style={{ color: !open ? theme.accentText : theme.muted, fontSize: 14.5, fontWeight: !open ? "700" : "600" }}>
              {t.guide.steps}
            </Text>
          </ButtonSurface>
          <ButtonSurface accessibilityRole="tab" accessibilityState={{ selected: open }}
            onPress={() => history.setOpen(true)}
            style={{
              flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 44, borderRadius: 999, backgroundColor: open ? theme.accent : "transparent",
            }}>
            <Icon name="history" size={16} color={open ? theme.accentText : theme.muted} />
            <Text style={{ color: open ? theme.accentText : theme.muted, fontSize: 14.5, fontWeight: open ? "700" : "600" }}>
              {copy.progressTitle}
            </Text>
          </ButtonSurface>
        </View>
      </View>

      {open ? <View style={[styles.panel, { gap: 12 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <Text accessibilityRole="header" style={styles.header}>{copy.progressPeriod}</Text>
          {data && <View style={{
            paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999,
            backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
          }}>
            <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "700" }}>
              {data.metric === "estimated_1rm" ? estimate : copy.metrics[data.metric]}
            </Text>
          </View>}
        </View>
        {history.error ? <Notice text={t.error} alert /> : !data ? <Text style={styles.muted}>{t.loading}</Text>
          : !data.points.length ? <View style={{
            flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16,
            backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
          }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.surface }}>
              <Icon name="history" size={18} color={theme.primaryStrong} />
            </View>
            <Text style={[styles.muted, { flex: 1 }]}>{copy.progressEmpty}</Text>
          </View> : <>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              style={{ padding: 12, borderRadius: 16, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border }}>
              <Svg viewBox="0 0 320 120" width="100%" height={132}>
                {[16, 60, 104].map(y => <Line key={y} x1={10} y1={y} x2={310} y2={y} stroke={theme.border} strokeWidth={1} strokeDasharray="4 4" />)}
                <Polyline points={history.line} fill="none" stroke={theme.primary} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                {history.dots.map(({ x, y }, i) => <Circle key={i} cx={x} cy={y} r={4.5} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />)}
              </Svg>
            </View>
            {data.metric === "estimated_1rm" && <Text style={styles.muted}>{copy.estimateNote}</Text>}
            <View style={{ gap: 0 }}>
              {data.points.map((point, index) => <View key={point.day} style={[
                { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 10 },
                index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}>
                <Text style={styles.muted}>{formatPlanDate(point.day, locale)}</Text>
                <Text style={[styles.body, { fontWeight: "700", fontVariant: ["tabular-nums"] }]}>
                  {resultLabel(t, number, point)}
                  {point.estimated_1rm != null && ` · ${number.format(point.estimated_1rm)}`}
                </Text>
              </View>)}
            </View>
          </>}
      </View> : <>
        <View style={[styles.panel, { gap: 4 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <Text accessibilityRole="header" style={styles.header}>{t.guide.steps}</Text>
            <View style={{ paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border }}>
              <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "700" }}>{number.format(localizedGuide.steps.length)}</Text>
            </View>
          </View>
          {localizedGuide.steps.map((step, index) => <View key={index} style={[
            { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10 },
            index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
          ]}>
            <View style={{
              width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center",
              backgroundColor: theme.accent, marginTop: 1,
            }}>
              <Text style={{ color: theme.accentText, fontSize: 13.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {number.format(index + 1)}
              </Text>
            </View>
            <Text style={[styles.body, { flex: 1, lineHeight: 23 }]}>{step}</Text>
          </View>)}
        </View>

        <View style={{
          flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 16, borderRadius: 20,
          backgroundColor: theme.soft, borderWidth: 1, borderColor: theme.accentOutline,
        }}>
          <View style={{
            width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center",
            backgroundColor: theme.surface,
          }}>
            <Icon name="eye" size={19} color={theme.primaryStrong} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text accessibilityRole="header" style={{ color: theme.accentText, fontSize: 15, fontWeight: "700" }}>
              {t.guide.mistake}
            </Text>
            <Text style={[styles.body, { lineHeight: 22 }]}>{localizedGuide.common_mistake}</Text>
          </View>
        </View>

        <ExerciseQuestions exerciseId={exerciseId} />
      </>}
    </View>}
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
