import { doseLabel } from "../../../../../../packages/shared/src/copy/workout";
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
export function WorkoutOverview({ model, workout, updateWeekPlan }: {
  model: ReturnType<typeof useWorkout>;
  workout: components["schemas"]["TodayWorkout"];
  updateWeekPlan: (plan: ReturnType<typeof useWorkout>["plan"], conflict?: string) => void;
}) {
  const { t, copy, locale, styles, ui, top, left, right, theme, busy, send, error, notice,
    week, setWeek, loadWeek, weekError, weekChangeError, plan, profileId, progress, weeklyGoal, setReportOpen } = model;
  const { status, preview, next } = workout;
  const heroPhoto = !week && preview && workoutPhotos[preview.setting];
  const idle = status === "skipped" || status === "rest_day" || status === "no_exercises" || status === "no_plan";
  const title = week ? copy.wholeWeek : idle ? copy.overviewTitles[status] : copy.title;
  const number = new Intl.NumberFormat(locale);
  const ready = status === "ready" && preview;
  const exerciseCount = t.dashboard.exerciseCount.replace("{count}", number.format(preview?.exercises.length ?? 0));
  // nnkienn: dùng cùng nhãn liều tập ở danh sách hôm nay và buổi kế tiếp
  function renderDose(rx: components["schemas"]["Prescription"] | null | undefined) {
    if (!rx) return <Text style={styles.muted}>{t.planEdit.noLoad}</Text>;
    const { volume, weight } = rx.hold_seconds ? { volume: doseLabel(t, number, rx), weight: undefined } : workoutDose(t, number, rx);
    return <View style={ui.tags}>
      <Text style={ui.dose}>{volume}</Text>
      {weight && <Text style={[ui.dose, ui.skyTag]}>{weight}</Text>}
    </View>;
  }

  // nnkienn: nút xem cả tuần mở cùng phân đoạn và cùng luồng tải lịch
  function selectWeek(value: boolean) {
    setWeek(value);
    if (value && !week) void loadWeek();
  }

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen tabbed>
      <View style={{ paddingTop: top }}><FitTopBar /></View>
      <View style={[ui.overview, ui.hero]}>
        {heroPhoto && <Image source={heroPhoto} resizeMode="cover" style={ui.heroImage} accessible={false} />}
        <View style={ui.heroRow}>
          <View style={ui.heroCopy}>
            <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {!week && preview && <View style={ui.tags}>
              <Text style={ui.tag}>{copy.sessionPosition.replace("{number}", number.format(preview.session_number))
                .replace("{total}", number.format(preview.session_count))}</Text>
              <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[preview.setting]}</Text>
            </View>}
          </View>
          {!heroPhoto && <Image source={fitMascot} style={ui.heroMascot} accessible={false} />}
        </View>
      </View>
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
        {!week && workout.pull_forward_session_id && <Button title={copy.pullForward}
          disabled={busy} onPress={() => send("pullForward")} />}
        {!week && <FreeActivity key={workout.day} onChange={progress.retry} />}
        {week && !!weekChangeError && <Notice text={weekChangeError} alert />}
        {week ? weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
          : plan && profileId ? <WeekPlan key={plan.id} plan={plan} profileId={profileId} today={workout.day}
            initialDay={idle && status !== "skipped" ? next?.day ?? workout.day : workout.day}
            onChange={updateWeekPlan} />
          : <Notice text={plan === null ? t.plan.empty : t.loading} />
        : ready ? <View style={ui.list}>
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
        </View> : idle ? <>
          <View style={styles.panel}>
            <Text accessibilityRole="header" style={styles.header}>{copy.nextWorkout}</Text>
            {next ? <>
              <View style={ui.tags}>
                <Text style={styles.body}>{formatPlanDate(next.day, locale)}</Text>
                <Text style={ui.tag}>{t.dashboard.exerciseCount.replace("{count}", number.format(next.preview.exercises.length))}</Text>
              </View>
              {next.preview.exercises.slice(0, 3).map((item, index) => <View key={`${item.exercise_id}-${index}`} style={styles.divider}>
                <Text style={ui.exerciseName}>{item.name_vi}</Text>
                {renderDose(item.prescription)}
              </View>)}
              {next.preview.exercises.length > 3 && <Text style={styles.muted}>
                {t.dashboard.moreExercises.replace("{count}", number.format(next.preview.exercises.length - 3))}
              </Text>}
            </> : <Text style={styles.muted}>{status === "no_plan" ? copy.noPlan : copy.noUpcoming}</Text>}
            {status === "no_plan" ? <Button title={t.plan.create} onPress={() => router.dismissTo("/")} />
              : <Button title={copy.viewWeek} onPress={() => selectWeek(true)} />}
          </View>
          <View style={[styles.panel, ui.completionWeek]}>
            <Text accessibilityRole="header" style={styles.header}>{copy.weekProgressTitle}</Text>
            <WorkoutWeekSummary week={progress} goal={weeklyGoal} />
            <Button title={copy.weekReport} variant="secondary" onPress={() => setReportOpen(true)} />
          </View>
        </> : null}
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
