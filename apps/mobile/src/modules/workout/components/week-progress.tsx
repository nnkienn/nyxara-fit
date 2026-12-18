import { usePendingSets } from "../hooks/use-pending-sets";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { activityChart, apiData, exerciseName, resultLabel, workoutWeekStats, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance } from "@/components/ui/appearance";
import { Button, ButtonSurface, dawnGradient, energyGradient, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

type Report = components["schemas"]["ActivityReport"];

// nnkienn: đọc báo cáo tuần theo múi giờ hồ sơ khi vào lại màn hình
export function useWorkoutWeek(profileId?: string, revision?: number, day?: string) {
  const { t } = useLanguage();
  const [result, setResult] = useState<{ report?: Report; error?: string; profileId: string }>();
  const [attempt, setAttempt] = useState(0);
  usePendingSets(profileId, useCallback(() => setAttempt(n => n + 1), []),
    useCallback((failure: unknown) => {
      if (profileId) setResult({ profileId, error: nativeError(failure, t) });
    }, [profileId, t]));
  useFocusEffect(useCallback(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void nativeApi.GET("/profiles/{profile_id}/reports", {
      params: { path: { profile_id: profileId }, query: { period: "week", day, include_activities: true } }, signal,
    }).then(apiData).then(report => {
      if (!signal.aborted) setResult({ profileId, report });
    }).catch((failure: unknown) => {
      if (!signal.aborted) setResult({ profileId, error: nativeError(failure, { sessionExpired: t.sessionExpired, error: t.journal.reportLoadError }) });
    });
    return () => controller.abort();
  }, [attempt, profileId, revision, day, t]));
  return {
    report: result?.profileId === profileId ? result?.report : undefined,
    error: result?.profileId === profileId ? result?.error : undefined,
    retry: () => setAttempt(value => value + 1),
  };
}

// nnkienn: chấm tiến độ theo số buổi đã tập và mục tiêu từ API
export function WeekDots({ done, goal }: { done: number; goal: number }) {
  const { theme } = useFitAppearance();
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
    {Array.from({ length: goal }, (_, index) => <View key={index} style={[
      { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.track },
      index < done && energyGradient(theme),
    ]} />)}
  </View>;
}

// nnkienn: số buổi theo báo cáo trong Cả tuần dùng trực tiếp planned_workouts của backend
export function WorkoutWeekSummary({ week }: {
  week: ReturnType<typeof useWorkoutWeek>;
}) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const [compare, setCompare] = useState(false);
  if (week.error) return <><Notice text={week.error} alert /><Button title={t.retry} variant="secondary" onPress={week.retry} /></>;
  if (!week.report) return <Text style={styles.muted}>{t.loading}</Text>;
  const stats = workoutWeekStats(week.report, t, locale);
  const goal = week.report.planned_workouts || undefined;
  const row = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 } as const;
  const number = new Intl.NumberFormat(locale);
  return <>
    <Text accessibilityRole="header" style={styles.title}>{t.workout.weekProgressTitle}</Text>
    <View style={styles.panel}>
      <Text style={[styles.body, { fontWeight: "700" }]}>{stats.range}</Text>
      <View style={[row, dawnGradient(theme), { marginHorizontal: -8, padding: 12, borderRadius: 20 }]}>
        <View style={{ width: 126, height: 126, alignItems: "center", justifyContent: "center", marginHorizontal: "auto" }}
          accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={126} height={126} style={{ position: "absolute" }}>
            {stats.metrics.map(({ key, color, fraction }, index) => {
              if (fraction == null) return null;
              const radius = !index || !goal ? 53 : 34;
              const length = 2 * Math.PI * radius;
              const stroke = index ? theme.water : theme.primaryBright;
              return <G key={key}>
                <Circle cx={63} cy={63} r={radius} fill="none" stroke={theme[color]} strokeOpacity={.14} strokeWidth={16} />
                {fraction > 0 && <Circle cx={63} cy={63} r={radius} fill="none" stroke={stroke} strokeWidth={16}
                  strokeLinecap="round" strokeDasharray={[length * fraction, length]} rotation={-90} origin="63,63" />}
              </G>;
            })}
          </Svg>
          <Icon name="workout" size={28} color={theme.primaryStrong} />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 112, gap: 8 }}>
          {stats.metrics.slice(0, 2).map(metric => <View key={metric.key}>
            <Text style={styles.body}>{metric.label}</Text>
            <Text style={[styles.title, { color: theme[metric.color] }]}>{metric.value}
              <Text style={{ color: theme[metric.color], fontSize: 24 }}>{metric.denominator}</Text></Text>
          </View>)}
        </View>
      </View>
      {!!stats.partial && <Text style={styles.muted}>{stats.partial}</Text>}
      <Text style={styles.muted}>{stats.rule}</Text>
      <View style={[row, styles.divider]}>
        {stats.metrics.slice(2).map(metric => <View key={metric.key} style={{ flexBasis: 112, flexGrow: 1 }}>
          <Text style={styles.body}>{metric.label}</Text>
          <Text style={[styles.header, { color: theme[metric.color] }]}>{metric.value}</Text>
        </View>)}
      </View>
      <ButtonSurface accessibilityState={{ expanded: compare }} onPress={() => setCompare(value => !value)}
        style={[row, styles.divider, { minHeight: 48 }]}>
        <Text style={[styles.body, { flex: 1, fontWeight: "600" }]}>{t.workout.compare}</Text>
        <Icon name="forward" size={18} color={theme.muted} style={{ transform: [{ rotate: compare ? "-90deg" : "90deg" }] }} />
      </ButtonSurface>
      {compare && <Text style={styles.muted}>{stats.periods}</Text>}
      {compare && stats.metrics.map(metric => <View key={metric.key} style={[row, { justifyContent: "space-between" }]}>
        <Text style={styles.body}>{metric.label}</Text>
        <Text style={styles.muted}>{metric.previous} → <Text style={{ color: theme[metric.color] }}>{metric.value}</Text></Text>
      </View>)}
    </View>
    {week.report.new_records.length > 0 && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{t.workout.newRecords}</Text>
      {week.report.new_records.map(record => <ButtonSurface key={record.exercise_id} accessibilityRole="link"
        onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: record.exercise_id } })}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={styles.link}>{exerciseName(locale, record)} · {resultLabel(t, number, record)}</Text>
      </ButtonSurface>)}
    </View>}
  </>;
}

// nnkienn: chi tiết vận động dùng đúng kỳ của trang Tiến độ
export function ActivityTrend({ report }: { report: Report }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const [index, setIndex] = useState<number>();
  const [picked, setPicked] = useState<string>();
  const n = new Intl.NumberFormat(locale);
  const { totals } = report.current;
  const { metrics, hasActivity, defaultIndex } = activityChart(report, t, locale);
  if (!hasActivity) return <View style={{ gap: 10 }}>
    <Text style={styles.muted}>{t.workout.emptyActivity}</Text>
    <Button title={t.workout.viewWorkout} variant="secondary" onPress={() => router.push("/workout")} />
  </View>;
  const metric = metrics[index ?? defaultIndex];
  const selected = metric?.points.find(point => picked ? point.day === picked : point.fraction > 0);
  const tint = metric?.color === "water" ? theme.waterSurface : theme.accent;
  const row = { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 6 } as const;
  const amount = { flex: 1, textAlign: "right" } as const;
  return <View style={{ gap: 10 }}>
    {totals.active_days > 0 && <Text style={styles.body}>{t.workout.activeCount.replace("{count}", n.format(totals.active_days))}</Text>}
    <View>
      <View style={row}>
        <View style={{ flex: 2 }} />
        <Text style={[styles.muted, amount]}>{t.workout.periodTotals}</Text>
        <Text style={[styles.muted, amount]}>{t.journal.comparison}</Text>
        <View style={{ width: 16 }} />
      </View>
      {metrics.map((item, i) => {
        const color = item === metric ? theme[item.color] : theme.text;
        const cells = <>
          <Text style={[styles.body, { flex: 2, color }]}>{item.label}</Text>
          <Text style={[styles.body, amount, { color, fontWeight: "700" }]}>{item.current}</Text>
          <Text style={[styles.muted, amount]}>{item.previous}</Text>
        </>;
        return item.points.length ? <ButtonSurface key={item.key} style={row}
          onPress={() => setIndex(item === metric ? -1 : i)} accessibilityState={{ expanded: item === metric }}>
          {cells}<Icon name="forward" size={16} color={color} style={{ transform: [{ rotate: item === metric ? "-90deg" : "90deg" }] }} />
        </ButtonSurface> : <View key={item.key} style={row}>{cells}<View style={{ width: 16 }} /></View>;
      })}
    </View>
    {metric && <>
      <Text style={[styles.body, { fontWeight: "700" }]}>{metric.chartLabel}</Text>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }} accessibilityLabel={metric.chartLabel}>
        {metric.points.map(point => <ButtonSurface key={point.day} onPress={() => setPicked(point.day)}
          accessibilityState={{ selected: selected?.day === point.day }}
          accessibilityLabel={point.date + ", " + point.value}
          style={{ flexGrow: 1, minWidth: 40, alignItems: "center", gap: 4, borderRadius: 12, paddingVertical: 6,
            backgroundColor: selected?.day === point.day ? tint : undefined }}>
          <Text style={styles.body}>{point.amount}</Text>
          <View style={{ height: 96, width: 22, justifyContent: "flex-end", borderBottomWidth: 2, borderColor: theme.track }}>
            <View style={{ backgroundColor: theme[metric.color], borderRadius: 6, height: 94 * point.fraction }} />
          </View>
          <Text style={styles.muted}>{point.tick}</Text>
        </ButtonSurface>)}
      </ScrollView>
      {selected && <View accessibilityLiveRegion="polite" style={[styles.row, dawnGradient(theme), { padding: 12, borderRadius: 16 }]}>
        <Text style={[styles.body, { fontWeight: "700" }]}>{selected.date}</Text>
        <Text style={styles.body}>{selected.summary}</Text>
      </View>}
    </>}
    {!!totals.partial_workouts && <Text style={styles.muted}>
      {t.workout.partial.replace("{count}", n.format(totals.partial_workouts))}
    </Text>}
    {report.new_records.length > 0 && <Text style={styles.header}>{t.workout.newRecords}</Text>}
    {report.new_records.map(record => <Text key={record.exercise_id} style={styles.body}>
      {exerciseName(locale, record)} · {resultLabel(t, n, record)}
    </Text>)}
  </View>;
}
