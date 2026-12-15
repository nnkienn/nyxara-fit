import { router, useFocusEffect } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { apiData, nutritionDayLabel, progressView, shiftCalendarDay, type components, type FitIconName } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { WeeklyShare } from "@/modules/journal/components/weekly-share";
import { ActivityTrend } from "@/modules/workout/components/week-progress";
import { WeeklyGarden } from "./habit-tree";

type Report = components["schemas"]["ActivityReport"];
type Summary = components["schemas"]["WeeklySummary"];

// nnkienn: chỉ mở chi tiết nhóm người dùng muốn xem
function ProgressSection({ title, caption, icon, children }: {
  title: string; caption: string; icon: FitIconName; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  return <View style={styles.panel}>
    <ButtonSurface accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}>
      <Icon name={icon} color={icon === "meal" ? theme.waterStrong : theme.primaryStrong} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.header}>{title}</Text>
        <Text style={styles.muted}>{caption}</Text>
      </View>
      <Icon name="forward" size={18} color={theme.muted} style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }} />
    </ButtonSurface>
    {open && children}
  </View>;
}

// nnkienn: một phản hồi cho cả câu chuyện và dữ liệu của kỳ đang xem
export function Progress({ profileId, initialDay }: { profileId: string; initialDay?: string | null }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const [period, setPeriod] = useState<Report["period"]>("week");
  const [day, setDay] = useState(initialDay ?? undefined);
  const [data, setData] = useState<{ report: Report; summary?: Summary }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setData(undefined);
    const path = { profile_id: profileId };
    const request = period === "week"
      ? nativeApi.GET("/profiles/{profile_id}/weekly-summary", { params: { path, query: { day } }, signal })
        .then(apiData).then(summary => ({ summary, report: summary.report }))
      : nativeApi.GET("/profiles/{profile_id}/reports", { params: { path, query: { day, period } }, signal })
        .then(apiData).then(report => ({ report }));
    void request.then(result => {
      if (!signal.aborted) setData(result);
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [attempt, day, period, profileId, t]));

  if (error) return <><Notice text={error} alert /><Button title={t.retry} onPress={() => setAttempt(value => value + 1)} /></>;
  if (!data) return <Notice text={t.loading} />;
  const { report, summary } = data;
  const { current, previous, today } = report;
  const view = progressView(report, t, locale, summary);
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const range = date.format(new Date(current.start_day)) + (period === "day" ? "" : " – " + date.format(new Date(current.end_day)));
  return <>
    <View style={styles.panel}>
      <View style={{ flexDirection: "row" }}>
        {(["day", "week", "month"] as const).map(item => <ButtonSurface key={item} accessibilityState={{ selected: item === period }}
          onPress={() => setPeriod(item)} style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center",
            borderRadius: 22, backgroundColor: item === period ? theme.accent : undefined }}>
          <Text style={item === period ? styles.link : styles.body}>{t.journal[item]}</Text>
        </ButtonSurface>)}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <ButtonSurface accessibilityLabel={t.journal.comparison} style={styles.iconButton} onPress={() => setDay(previous.through_day)}>
          <Icon name="back" color={theme.primaryStrong} />
        </ButtonSurface>
        <Text style={[styles.body, { flex: 1, textAlign: "center", fontWeight: "700" }]}>{range}</Text>
        {current.end_day < today ? <ButtonSurface accessibilityLabel={t.journal.nextPeriod} style={styles.iconButton}
          onPress={() => setDay(shiftCalendarDay(current.end_day, 1))}><Icon name="forward" color={theme.primaryStrong} /></ButtonSurface>
          : <View style={{ width: 44 }} />}
      </View>
      {current.end_day < today && <Button title={t.dashboard.today} variant="secondary" onPress={() => setDay(undefined)} />}
    </View>
    {summary && <WeeklyGarden summary={summary} />}
    {view.empty ? <Text style={styles.body}>{t.journal.emptyReport}</Text> : <>
      <ProgressSection title={t.workout.trend} caption={view.movement} icon="workout">
        <ActivityTrend report={report} />
      </ProgressSection>
      <ProgressSection title={t.journal.title} caption={view.intake} icon="meal">
        {view.food.map(([label, value]) => <Text key={label} style={styles.body}>{label} · {value}</Text>)}
        {summary?.nutrition?.days.map(entry => <Text style={styles.muted} key={entry.day}>{nutritionDayLabel(entry, t, locale)}</Text>)}
        <Button title={t.coach.openJournal} variant="secondary" onPress={() => router.push("/journal")} />
      </ProgressSection>
      <ProgressSection title={t.journal.weight} caption={view.latest} icon="weight">
        {view.weight.map(([label, value]) => <Text key={label} style={styles.body}>{label} · {value}</Text>)}
        {view.weights.length > 1 && <>
          <Svg width="100%" height={80} viewBox="0 0 300 80">
            <Polyline points={view.weights.map(({ x, y }) => x + "," + y).join(" ")} fill="none" stroke={theme.waterStrong} strokeWidth={2.5} />
            {view.weights.map(point => <Circle key={point.day} cx={point.x} cy={point.y} r={3} fill={theme.waterStrong} />)}
          </Svg>
          {view.weights.map(point => <Text key={point.day} style={styles.body}>{point.label} · {point.value}</Text>)}
        </>}
        <Button title={t.dashboard.logWeight} variant="secondary" onPress={() => router.push({ pathname: "/journal", params: { entry: "weight" } })} />
      </ProgressSection>
      {summary && <WeeklyShare profileId={profileId} day={current.start_day} />}
    </>}
  </>;
}
