import { useLanguage } from "@/components/localization/language";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { Image, Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { useFitAppearance } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError } from "@/client/api";
import { ExerciseQuestions } from "../components/exercise-questions";
import { Button, ButtonSurface, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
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
  const { t, locale } = useLanguage();
  const navigation = useNavigation();
  const { top } = useSafeAreaInsets();
  const [guide, setGuide] = useState<Guide>();
  const record = guide?.personal_record;
  const number = new Intl.NumberFormat(locale);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [simpleMode, setSimpleMode] = useState(false);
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

  // nnkienn: chỉ mở liên kết theo thao tác của người dùng, không nhúng video
  async function open(url: string) {
    try { await Linking.openURL(url); } catch { setError(t.error); }
  }

  if (notFound) return <RouteUnavailable />;
  return <Screen>
    {error ? <Notice text={error} alert /> : null}
    {!guide && !error && <Notice text={t.loading} />}
    {guide && apiUrl && <View style={[styles.panel, simpleMode && { marginTop: top }]}>
      <Text accessibilityRole="header" style={styles.title}>{guide.name_vi}</Text>
      {record && <Text style={simpleMode ? styles.simpleBody : styles.body}>{t.workout.personalRecord} · {record.weight_kg != null &&
        t.planEdit.weightValue.replace("{weight}", number.format(record.weight_kg)) + " × "}
        {t.workout.recordReps.replace("{count}", number.format(record.reps))}</Text>}
      <Image
        accessible accessibilityLabel={`${t.guide.illustration} ${guide.name_vi}`}
        source={{ uri: apiUrl + guide.image_url }}
        resizeMode="contain"
        style={{ width: "100%", height: 270, borderRadius: theme.radius, backgroundColor: theme.background }}
      />
      {guide.image_credit && <View style={styles.row}>
        <ButtonSurface accessibilityRole="link" style={{ minHeight: simpleMode ? theme.buttonLargeHeight : theme.buttonIconSize, justifyContent: "center" }} onPress={() => { if (guide.image_credit) void open(guide.image_credit.source); }}>
          <Text style={simpleMode ? styles.simpleBody : styles.link}>{guide.image_credit.author}</Text>
        </ButtonSurface>
        <ButtonSurface accessibilityRole="link" style={{ minHeight: simpleMode ? theme.buttonLargeHeight : theme.buttonIconSize, justifyContent: "center" }} onPress={() => { if (guide.image_credit) void open(guide.image_credit.license_url); }}>
          <Text style={simpleMode ? styles.simpleBody : styles.link}>{t.guide.license}</Text>
        </ButtonSurface>
      </View>}
      <Text accessibilityRole="header" style={styles.header}>{t.guide.steps}</Text>
      {guide.steps.map((step, index) => <Text key={index} style={simpleMode ? styles.simpleBody : styles.body}>{index + 1}. {step}</Text>)}
      <View style={[styles.notice, styles.row]}>
        <Text accessibilityRole="header" style={styles.header}>{t.guide.mistake}</Text>
        <Text style={simpleMode ? styles.simpleBody : styles.body}>{guide.common_mistake}</Text>
      </View>
      {guide.video_url && <Button large={simpleMode} title={t.guide.video} onPress={() => { if (guide.video_url) void open(guide.video_url); }} />}
      {simpleMode && <Button title={t.back} large variant="secondary" onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/");
      }} />}
    </View>}
    {guide && !simpleMode && <ExerciseQuestions exerciseId={exerciseId} />}
    <Text style={simpleMode ? styles.simpleBody : styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
