import { resultLabel } from "../../../../../../packages/shared/src/copy/workout";
import { usePendingSets } from "../hooks/use-pending-sets";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { apiData, formatPlanDate, shiftCalendarDay, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance } from "@/components/ui/appearance";
import { Button, energyGradient, Notice, useFitStyles } from "@/components/ui/primitives";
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
      params: { path: { profile_id: profileId }, query: { period: "week", day } }, signal,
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

// nnkienn: dùng cùng tiến độ tuần ở ngày nghỉ và sau khi lưu buổi tập
export function WorkoutWeekSummary({ week, goal }: { week: ReturnType<typeof useWorkoutWeek>; goal?: number | null }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const { report, error, retry } = week;
  if (error) return <><Notice text={error} alert /><Button title={t.retry} variant="secondary" onPress={retry} /></>;
  if (!report) return <Text style={styles.muted}>{t.loading}</Text>;
  const number = new Intl.NumberFormat(locale);
  const done = report.current.totals.completed_workouts;
  const message = goal == null ? `${t.journal.workouts}: ${number.format(done)}` : t.dashboard.weekProgress
    .replace("{done}", number.format(done)).replace("{planned}", number.format(goal));
  return <>
    <Text style={styles.body}>{message}</Text>
    <Text style={styles.body}>{t.freeActivity.days} · {number.format(report.current.totals.active_days)}</Text>
    <Text style={styles.body}>{t.freeActivity.summary.replace("{count}", number.format(report.current.totals.activity_minutes))}</Text>
    {goal != null && <WeekDots done={done} goal={goal} />}
  </>;
}

// nnkienn: đọc số tổng và chi tiết các ngày của báo cáo tuần đã tải
export function WeekReport({ week, plan }: {
  week: ReturnType<typeof useWorkoutWeek>; plan?: components["schemas"]["Plan"];
}) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const n = new Intl.NumberFormat(locale);
  const { report, error, retry } = week;
  if (error) return <><Notice text={error} alert /><Button title={t.retry} variant="secondary" onPress={retry} /></>;
  if (!report) return <Notice text={t.loading} />;
  const byDay = new Map(report.days.map(entry => [entry.day, entry]));
  const days = plan ? Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(report.current.start_day, offset))
    : report.days.map(entry => entry.day);
  const planned = new Map(plan?.sessions.map(session => [session.day, session.status]));
  return <View style={styles.panel}>
    <Text style={styles.header}>{t.journal.currentPeriod}</Text>
    <Text style={styles.muted}>{formatPlanDate(report.current.start_day, locale)} – {formatPlanDate(report.current.through_day, locale)}</Text>
    <Text style={styles.body}>{t.journal.workouts}: {n.format(report.current.totals.completed_workouts)}</Text>
    {!!report.current.totals.partial_workouts && <Text style={styles.body}>
      {t.workout.partial.replace("{count}", n.format(report.current.totals.partial_workouts))}
    </Text>}
    <Text style={styles.body}>{t.journal.sets}: {n.format(report.current.totals.completed_sets)}</Text>
    <Text style={styles.body}>{t.freeActivity.days} · {n.format(report.current.totals.active_days)}</Text>
    <Text style={styles.body}>{t.freeActivity.summary.replace("{count}", n.format(report.current.totals.activity_minutes))}</Text>
    {report.new_records.length > 0 && <Text style={styles.header}>{t.workout.newRecords}</Text>}
    {report.new_records.map(record => <Text key={record.exercise_id} style={styles.body}>
      {record.name_vi} · {resultLabel(t, n, record)}
    </Text>)}
    <Text style={styles.header}>{t.journal.data}</Text>
    <View accessibilityLabel={t.dashboard.weekDays} style={styles.row}>
      {days.map(day => {
        const entry = byDay.get(day);
        const label = formatPlanDate(day, locale);
        const status = entry && entry.completed_workouts > 0 ? t.dashboard.weekDone
          : planned.get(day) === "skipped" ? t.planEdit.sessionStatus.skipped
          : plan ? planned.has(day) ? t.dashboard.weekPlanned : t.dashboard.weekRest : undefined;
        return <View key={day} accessible accessibilityLabel={status ? `${label}: ${status}` : undefined} style={[styles.row, styles.divider]}>
          <Text style={styles.body}>{label}</Text>
          {status && <Text style={styles.muted}>{status}</Text>}
          {entry && <Text style={styles.muted}>{t.journal.workouts}: {n.format(entry.completed_workouts)}</Text>}
        </View>;
      })}
    </View>
  </View>;
}
