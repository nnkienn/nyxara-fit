import { useLanguage } from "@/components/localization/language";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiData, type components } from "@nyxara-fit/shared";
import { useFitAppearance } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError } from "@/client/api";
import { ExerciseQuestions } from "../components/exercise-questions";
import { Button, Notice, Screen, useFitStyles } from "@/components/ui/primitives";

type Guide = components["schemas"]["ExerciseDetail"];

// nnkienn: hướng dẫn bài có ảnh và tùy chọn mở video đã duyệt
export default function Detail() {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { exerciseId } = useLocalSearchParams<{ exerciseId: string }>();
  const [guide, setGuide] = useState<Guide>();
  const [error, setError] = useState("");
  const [simpleMode, setSimpleMode] = useState(false);
  useEffect(() => {
    if (!exerciseId) return;
    let active = true;
    Promise.all([
      nativeApi.GET("/profiles/me"),
      nativeApi.GET("/exercises/{exercise_id}", { params: { path: { exercise_id: exerciseId } } }),
    ]).then(([profile, result]) => {
      if (!active) return;
      setSimpleMode(apiData(profile).ui_mode === "simple");
      setGuide(apiData(result));
    })
      .catch((failure: unknown) => { if (active) setError(nativeError(failure, t)); });
    return () => { active = false; };
  }, [exerciseId]);

  // nnkienn: chỉ mở liên kết theo thao tác của người dùng, không nhúng video
  async function open(url: string) {
    try { await Linking.openURL(url); } catch { setError(t.error); }
  }

  return <Screen>
    {error ? <Notice text={error} alert /> : null}
    {!guide && !error && <Notice text={t.loading} />}
    {guide && apiUrl && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{guide.name_vi}</Text>
      <Image
        accessible accessibilityLabel={`${t.guide.illustration} ${guide.name_vi}`}
        source={{ uri: apiUrl + guide.image_url }}
        resizeMode="contain"
        style={{ width: "100%", height: 270, borderRadius: theme.radius, backgroundColor: theme.background }}
      />
      {guide.image_credit && <View style={styles.row}>
        <Pressable accessibilityRole="link" onPress={() => { if (guide.image_credit) void open(guide.image_credit.source); }}>
          <Text style={styles.link}>{guide.image_credit.author}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => { if (guide.image_credit) void open(guide.image_credit.license_url); }}>
          <Text style={styles.link}>{t.guide.license}</Text>
        </Pressable>
      </View>}
      <Text accessibilityRole="header" style={styles.header}>{t.guide.steps}</Text>
      {guide.steps.map((step, index) => <Text key={index} style={simpleMode ? styles.simpleBody : styles.body}>{index + 1}. {step}</Text>)}
      <View style={[styles.notice, styles.row]}>
        <Text accessibilityRole="header" style={styles.header}>{t.guide.mistake}</Text>
        <Text style={simpleMode ? styles.simpleBody : styles.body}>{guide.common_mistake}</Text>
      </View>
      {guide.video_url && <Button large={simpleMode} title={t.guide.video} onPress={() => { if (guide.video_url) void open(guide.video_url); }} />}
    </View>}
    {guide && exerciseId && !simpleMode && <ExerciseQuestions key={exerciseId} exerciseId={exerciseId} />}
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
