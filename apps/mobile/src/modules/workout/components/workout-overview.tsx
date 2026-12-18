import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { Image, View } from "react-native";
import { doseLabel, exerciseName, formatPlanDate, workoutDose, type components } from "@nyxara-fit/shared";
import { apiUrl } from "@/client/api";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { Button, ButtonSurface, Icon, Notice, Screen } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { fitMascot } from "@/modules/health/components/fit-mascot-activity";
import { RestDayArt } from "@/modules/home/components/home-overview";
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
            style={[ui.segmentItem, week === value && ui.segmentItemActive]} pressedStyle={ui.segmentItemActive}>
            <Text style={[ui.segmentText, week === value && ui.segmentTextActive]}>{label}</Text>
          </ButtonSurface>)}
        </View>
        {error ? <Notice text={error} alert /> : null}
        {notice ? <Notice text={notice} /> : null}
        {!week && !completionDetails && <View style={status === "rest_day" ? ui.heroRest : ui.hero}>
          {heroPhoto && <Image source={heroPhoto} resizeMode="cover" style={ui.heroImage} accessible={false} />}
          <View style={ui.heroRow}>
            <View style={ui.heroCopy}>
              {ready ? <>
                <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
                <Text accessibilityRole="header" style={styles.title}>{copy.sessionPosition.replace("{number}", number.format(ready.session_number))
                  .replace("{total}", number.format(ready.session_count))}</Text>
                {status === "ended" && <Text style={styles.body}>{copy.restartHint}</Text>}
                <View style={ui.tags}>
                  <Text style={ui.tag}>{exerciseCount}</Text>
                  <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[ready.setting]}</Text>
                </View>
              </> : <>
                <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
                <Text accessibilityRole="header" style={styles.header}>{overviewTitle}</Text>
                {status === "rest_day" && <Text style={styles.muted}>{t.planEdit.restHint}</Text>}
                {status === "no_plan" && <Text style={styles.muted}>{copy.noPlan}</Text>}
                {status === "no_exercises" && <Text style={styles.muted}>{copy.noExercises}</Text>}
                <View style={ui.heroAction}>
                  {status === "no_plan"
                    ? <Button title={t.plan.create} onPress={() => router.dismissTo("/")} />
                    : <Button title={copy.wholeWeek} variant="secondary" leadingIcon="calendar" onPress={() => selectWeek(true)} />}
                </View>
              </>}
            </View>
            {!heroPhoto && (status === "rest_day"
              ? <View style={ui.restArt} accessible={false}><RestDayArt /></View>
              : <Image source={fitMascot} style={ui.heroMascot} accessible={false} />)}
          </View>
        </View>}
        {week && !!weekChangeError && <Notice text={weekChangeError} alert />}
        {week ? <>
          <WorkoutWeekSummary week={progress} />
          {weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
          : plan && profileId ? <WeekPlan key={plan.id} plan={plan} profileId={profileId} today={workout.day}
            initialDay={initialDay} report={progress.report} pullForwardId={idle ? workout.pull_forward_session_id : null} onToday={() => selectWeek(false)}
            onChange={updateWeekPlan} />
          : plan === null ? <View style={styles.panel}><Text style={styles.body}>{t.plan.empty}</Text>
            <Button title={t.plan.create} onPress={() => router.dismissTo("/")} /></View> : <Notice text={t.loading} />}
          {progress.report && <FreeActivity report={progress.report} onChange={progress.retry} />}
        </> : <>
          {ready && <View style={ui.queueCard}>
            <View style={ui.queueHead}>
              <View style={ui.queueTitleWrap}>
                <Text accessibilityRole="header" style={ui.queueTitle}>{copy.scheduled}</Text>
                <Text style={styles.muted}>{copy.guideHint}</Text>
              </View>
              <View style={ui.queueCount} accessibilityLabel={exerciseCount}>
                <Text style={ui.queueCountText}>{number.format(ready.exercises.length)}</Text>
              </View>
            </View>
            <View style={ui.queueList}>
              {ready.exercises.map((item, index) =>
                <ButtonSurface key={`${item.exercise_id}-${index}`} accessibilityRole="button"
                  style={[ui.exerciseRow, index > 0 && ui.queueRowDivider]}
                  pressedStyle={ui.exercisePressed}
                  onPress={() => {
                    void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined);
                    void send({ action: "select_exercise", position: index });
                  }}>
                  <View style={ui.thumbnail}>
                    {item.image_url && apiUrl ? <Image source={{ uri: apiUrl + item.image_url }} style={ui.thumbnailImage} accessible={false} />
                      : <Icon name="workout" color={theme.primaryStrong} />}
                    <View style={ui.badge}><Text style={ui.badgeText}>{number.format(index + 1)}</Text></View>
                  </View>
                  <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
                    <Text style={ui.exerciseName}>{exerciseName(locale, item)}</Text>
                    {renderDose(item.prescription)}
                  </View>
                  <Icon name="play" size={18} color={theme.primaryStrong} />
                </ButtonSurface>)}
            </View>
          </View>}
          {completionDetails}
          <FreeActivity key={workout.day} today={workout.day} />
          {next && <ButtonSurface accessibilityRole="button" style={ui.nextCard} pressedStyle={ui.exercisePressed}
            onPress={() => selectWeek(true, next.day)}>
            <View style={ui.nextIcon} accessible={false}>
              <Icon name="calendar" size={19} color={theme.primaryStrong} />
            </View>
            <View style={ui.nextCopy}>
              <Text style={ui.nextLabel}>{copy.nextWorkout}</Text>
              <Text style={ui.nextDate}>{formatPlanDate(next.day, locale)}</Text>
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
