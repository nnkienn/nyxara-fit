import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { apiData, nutritionDayLabel, weeklyNutrition, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { WeeklyShare } from "./weekly-share";

// nnkienn: đọc tổng kết dinh dưỡng tuần cùng số buổi đã tập từ API
export function WeeklyNutrition({ profileId }: { profileId: string }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [summary, setSummary] = useState<components["schemas"]["WeeklySummary"]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void nativeApi.GET("/profiles/{profile_id}/weekly-summary", {
      params: { path: { profile_id: profileId } }, signal,
    }).then(apiData).then(result => {
      if (!signal.aborted) setSummary(result);
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [attempt, profileId, t]));

  if (summary && !summary.nutrition) return null;
  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.header}>{t.nutrition.weekly}</Text>
    {error ? <><Notice text={error} alert /><Button title={t.retry} onPress={() => setAttempt(value => value + 1)} /></>
      : !summary ? <Notice text={t.loading} /> : <>
        {weeklyNutrition(summary, t, locale).map(([label, value]) =>
          <Text key={label} style={styles.body}>{label} · {value}</Text>)}
        {locale === "vi" && <Text style={styles.muted}>{summary.message}</Text>}
        <WeeklyShare profileId={profileId} day={summary.report.current.start_day} />
        {summary.nutrition?.days.map(entry => <Text style={styles.body} key={entry.day}>{nutritionDayLabel(entry, t, locale)}</Text>)}
      </>}
  </View>;
}
