import { router } from "expo-router";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import type { ReactNode } from "react";
import { Image, View } from "react-native";
import { formatPlanDate, type components } from "@nyxara-fit/shared";
import { apiUrl } from "@/client/api";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { Button, ButtonSurface, Icon, Notice, Screen } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import type { useWorkout } from "../hooks/use-workout";
import { WeekPlan } from "./week-plan";

const gymPhoto = require("../../../../../web/public/images/nyxara-fit-gym-workout.webp");
const homePhoto = require("../../../../../web/public/images/dashboard-training.webp");
const workoutPhotos = { gym: gymPhoto, home: homePhoto, park: homePhoto, other: homePhoto } as const;

// nnkienn: ghép xem trước buổi hôm nay với lịch cả tuần
export function WorkoutOverview({ model, workout, title, actions, dose, updateWeekPlan }: {
  model: ReturnType<typeof useWorkout>;
  workout: components["schemas"]["TodayWorkout"];
  title: string;
  actions: ReactNode;
  dose: (prescription: components["schemas"]["Prescription"]) => string;
  updateWeekPlan: (plan: ReturnType<typeof useWorkout>["plan"], conflict?: string) => void;
}) {
  const { t, copy, locale, styles, ui, top, left, right, theme, busy, send, error, notice,
    week, setWeek, loadWeek, weekError, weekChangeError, plan, profileId } = model;
  const { status, preview } = workout;
  const number = new Intl.NumberFormat(locale);
  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen tabbed>
      <View style={{ paddingTop: top }}><FitTopBar /></View>
      <View style={ui.hero}>
        {!week && preview && <Image source={workoutPhotos[preview.setting]} resizeMode="cover" style={ui.heroImage} accessible={false} />}
        <View style={ui.heroCopy}>
          <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
          <Text accessibilityRole="header" style={styles.title}>{week ? copy.wholeWeek : title}</Text>
          {!week && preview && <View style={ui.tags}>
            <Text style={ui.tag}>{copy.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</Text>
            <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[preview.setting]}</Text>
          </View>}
        </View>
      </View>
      <View style={ui.body}>
        <View style={ui.segment} accessibilityRole="tablist">
          {([[false, t.dashboard.today], [true, copy.wholeWeek]] as const).map(([value, label]) => <ButtonSurface key={label}
            accessibilityRole="tab" accessibilityState={{ selected: week === value }}
            onPress={() => { setWeek(value); if (value && !week) void loadWeek(); }}
            style={[ui.segmentItem, week === value && styles.controlSelected]} pressedStyle={styles.controlSelected}>
            <Text style={[ui.segmentText, week === value && ui.segmentTextActive]}>{label}</Text>
          </ButtonSurface>)}
        </View>
        {error ? <Notice text={error} alert /> : null}
        {notice ? <Notice text={notice} /> : null}
        {week && !!weekChangeError && <Notice text={weekChangeError} alert />}
        {week ? weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
          : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} onChange={updateWeekPlan} />
          : <Notice text={plan === null ? t.plan.empty : t.loading} />
        : status === "ready" && preview ? <View style={ui.list}>
          {preview.exercises.map((item, index) =>
            <ButtonSurface key={`${item.exercise_id}-${index}`} accessibilityRole="link" accessibilityLabel={`${number.format(index + 1)}. ${item.name_vi}`} style={ui.exercise}
              pressedStyle={ui.exercisePressed}
              onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: item.exercise_id } })}>
              <View style={ui.thumbnail}>
                {item.image_url && apiUrl ? <Image source={{ uri: apiUrl + item.image_url }} style={ui.thumbnailImage} accessible={false} />
                  : <Icon name="workout" color={theme.primaryStrong} />}
                <View style={ui.badge}><Text style={ui.badgeText}>{number.format(index + 1)}</Text></View>
              </View>
              <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
                <Text style={ui.exerciseName}>{item.name_vi}</Text>
                {item.prescription && <Text style={ui.dose}>{dose(item.prescription)}</Text>}
              </View>
              <Icon name="back" size={18} color={theme.muted} style={{ transform: [{ rotate: "180deg" }] }} />
            </ButtonSurface>)}
        </View> : <View style={styles.panel}>{actions}</View>}
        <Text style={styles.muted}>{t.medicalNote}</Text>
      </View>
    </Screen>
    {!week && status === "ready" && preview && <View style={[ui.dock, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
      <Button title={copy.startTraining} busy={busy} leadingIcon="play" minimumHeight={56}
        onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send({ action: "start" }); }} />
    </View>}
    <FitTabBar active="workout" />
  </View>;
}
