import { doseLabel } from "../../../../../../packages/shared/src/copy/workout";
import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { Image, View } from "react-native";
import { formatPlanDate, workoutDose, type components } from "@nyxara-fit/shared";
import { apiUrl } from "@/client/api";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { Button, ButtonSurface, Icon, Notice, Screen } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { fitMascot } from "@/modules/health/components/fit-mascot-activity";
import type { useWorkout } from "../hooks/use-workout";
import { FreeActivity } from "./free-activity";
import { WeekPlan } from "./week-plan";
import { WorkoutWeekSummary } from "./week-progress";

const gymPhoto = require("../../../../../web/public/images/nyxara-fit-gym-workout.webp");
const homePhoto = require("../../../../../web/public/images/dashboard-training.webp");
const parkPhoto = require("../../../../../web/public/images/dashboard-run.webp");
const workoutPhotos = { gym: gymPhoto, home: homePhoto, park: parkPhoto, other: undefined } as const;

// nnkienn: ghép xem trước buổi hôm nay với lịch cả tuần
export function WorkoutOverview({ model, workout, updateWeekPlan, completionDetails }: {
  completionDetails: ReactNode;
  model: ReturnType<typeof useWorkout>;
  workout: components["schemas"]["TodayWorkout"];
  updateWeekPlan: (plan: ReturnType<typeof useWorkout>["plan"], conflict?: string) => void;
}) {
  const { t, copy, locale, styles, ui, top, left, right, theme, busy, send, error, notice,
    week, setWeek, loadWeek, weekError, weekChangeError, plan, profileId, progress, idle, overviewTitle } = model;
  const { status, preview, completion } = workout;
  const [initialDay, setInitialDay] = useState<string>();
  const next = completion ? completion.next_session : workout.next;
  const heroPhoto = !week && preview && workoutPhotos[preview.setting];
  const number = new Intl.NumberFormat(locale);
  const ready = workout.primary_action === "start" && preview;
  const exerciseCount = t.dashboard.exerciseCount.replace("{count}", number.format(preview?.exercises.length ?? 0));
  // nnkienn: hiển thị liều tập được giao trong buổi hôm nay
  function renderDose(rx: components["schemas"]["Prescription"] | null | undefined) {
    if (!rx) return <Text style={styles.muted}>{copy.freeSets}</Text>;
    const { volume, weight } = rx.hold_seconds ? { volume: doseLabel(t, number, rx), weight: undefined } : workoutDose(t, number, rx);
    return <View style={ui.tags}>
      <Text style={ui.dose}>{volume}</Text>
      {weight && <Text style={[ui.dose, ui.skyTag]}>{weight}</Text>}
    </View>;
  }

  // nnkienn: nút xem cả tuần mở cùng phân đoạn và cùng luồng tải lịch
  function selectWeek(value: boolean, day?: string) {
    if (value === week) return;
    setInitialDay(day);
    setWeek(value);
    if (value) void loadWeek();
  }

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen tabbed>
      <View style={{ paddingTop: top }}><FitTopBar /></View>
      <View style={[ui.overview, ui.body]}>
        <View style={ui.segment} accessibilityRole="tablist">
          {([[false, t.dashboard.today], [true, copy.wholeWeek]] as const).map(([value, label]) => <ButtonSurface key={label}
            accessibilityRole="tab" accessibilityState={{ selected: week === value }}
            onPress={() => selectWeek(value)}
            style={[ui.segmentItem, week === value && styles.controlSelected]} pressedStyle={styles.controlSelected}>
            <Text style={[ui.segmentText, week === value && ui.segmentTextActive]}>{label}</Text>
          </ButtonSurface>)}
        </View>
        {error ? <Notice text={error} alert /> : null}
        {notice ? <Notice text={notice} /> : null}
        {!week && !completionDetails && <View style={ui.hero}>
          {heroPhoto && <Image source={heroPhoto} resizeMode="cover" style={ui.heroImage} accessible={false} />}
          <View style={ui.heroRow}>
            <View style={ui.heroCopy}>
              {ready ? <>
                <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
                <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
                {status === "ended" && <Text style={styles.body}>{copy.restartHint}</Text>}
                <View style={ui.tags}>
                  <Text style={ui.tag}>{copy.sessionPosition.replace("{number}", number.format(ready.session_number))
                    .replace("{total}", number.format(ready.session_count))}</Text>
                  <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[ready.setting]}</Text>
                </View>
              </> : <>
                <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
                <Text accessibilityRole="header" style={styles.header}>{overviewTitle}</Text>
                {status === "no_plan" && <Button title={t.plan.create} onPress={() => router.dismissTo("/")} />}
              </>}
            </View>
            {!heroPhoto && <Image source={fitMascot} style={ui.heroMascot} accessible={false} />}
          </View>
        </View>}
        {week && !!weekChangeError && <Notice text={weekChangeError} alert />}
        {week ? <>
          <WorkoutWeekSummary week={progress} goal={plan?.sessions.length} />
          {weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
          : plan && profileId ? <WeekPlan key={plan.id} plan={plan} profileId={profileId} today={workout.day}
            initialDay={initialDay ?? workout.day} report={progress.report} pullForwardId={idle ? workout.pull_forward_session_id : null} onToday={() => selectWeek(false)}
            onChange={updateWeekPlan} />
          : plan === null ? <View style={styles.panel}><Text style={styles.body}>{t.plan.empty}</Text>
            <Button title={t.plan.create} onPress={() => router.dismissTo("/")} /></View> : <Notice text={t.loading} />}
          {progress.report && <FreeActivity report={progress.report} onChange={progress.retry} />}
        </> : <>
          {ready && <View style={ui.list}>
            <Text style={styles.muted}>{copy.guideHint}</Text>
            {ready.exercises.map((item, index) =>
              <ButtonSurface key={`${item.exercise_id}-${index}`} accessibilityRole="link" style={ui.exercise}
                pressedStyle={ui.exercisePressed}
                onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: item.exercise_id } })}>
                <View style={ui.thumbnail}>
                  {item.image_url && apiUrl ? <Image source={{ uri: apiUrl + item.image_url }} style={ui.thumbnailImage} accessible={false} />
                    : <Icon name="workout" color={theme.primaryStrong} />}
                  <View style={ui.badge}><Text style={ui.badgeText}>{number.format(index + 1)}</Text></View>
                </View>
                <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
                  <Text style={ui.exerciseName}>{item.name_vi}</Text>
                  {renderDose(item.prescription)}
                </View>
                <Icon name="back" size={18} color={theme.muted} style={{ transform: [{ rotate: "180deg" }] }} />
              </ButtonSurface>)}
          </View>}
          {completionDetails}
          <FreeActivity key={workout.day} today={workout.day} />
          {next && <ButtonSurface accessibilityRole="button" style={ui.exercise} pressedStyle={ui.exercisePressed}
            onPress={() => selectWeek(true, next.day)}>
            <Icon name="calendar" color={theme.primaryStrong} />
            <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 4 }}>
              <Text style={styles.body}>{copy.nextWorkout}</Text>
              <Text style={ui.trackLabel}>{formatPlanDate(next.day, locale)}</Text>
            </View>
            <Icon name="forward" size={18} color={theme.muted} />
          </ButtonSurface>}
        </>}
        <Text style={styles.muted}>{t.medicalNote}</Text>
      </View>
    </Screen>
    {!week && ready && <View style={[ui.dock, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Button title={`${copy.startTraining} · ${exerciseCount}`} busy={busy} leadingIcon="play" minimumHeight={56}
        onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send({ action: "start" }); }} />
    </View>}
    <FitTabBar active="workout" />
  </View>;
}
