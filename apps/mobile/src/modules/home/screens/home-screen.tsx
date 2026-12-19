import type { ReactNode } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiUrl } from "@/client/api";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { CoachConsent,CoachHeader,CoachProfile,CoachScreening,PlanBuildStatus,PlanReview } from "@/modules/health/components/coach-setup";
import { Button,Notice,Screen } from "@/components/ui/primitives";

import { Progress } from "../components/progress";

import { useHome } from "../hooks/use-home";
import { HomeSettings } from "../components/home-settings";
import { HomeOverview } from "../components/home-overview";

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home({ workout }: { workout?: ReactNode }) {
  const model = useHome(!!workout);
  const {
    t, id, status, busy, error, load, mode, view, styles, week, plan, edit, verify, finishSetup, setVerify, setEdit,
    planReadFailed, creating, planReady, setPlanReady, generate, easy, choosingGoal, saveStartingGoal,
  } = model;

  if (model.offlineHome) return <Screen>
    <Notice text={t.offline} large={mode === "simple"} />
    <Button title={t.journal.logMeal} large={mode === "simple"} onPress={() => router.navigate("/journal")} />
    <Button title={t.retry} variant="secondary" large={mode === "simple"} onPress={load} />
  </Screen>;

  if (!apiUrl) return <Screen><Notice text={t.apiMissing} alert /></Screen>;
  if (!id || !status) {
    return <Screen>
      {id ? (busy ? <Notice text={t.loading} /> : <>
        <Notice text={error || t.error} alert /><Button title={t.retry} onPress={load} />
      </>) : <SignInForm onSignedIn={load} checkingSession={busy} sessionError={error} />}
    </Screen>;
  }

  const simple = mode === "simple";
  if (view === "report" || view === "recap") {
    if (!simple) return <Screen><Progress key={id} profileId={id}
      initialDay={view === "recap" ? week.report?.weekly_recap_day : undefined} /></Screen>;
    const goal = week.report?.planned_workouts || undefined;
    const n = new Intl.NumberFormat(model.locale);
    return <Screen>
      {week.error ? <><Notice text={week.error} alert large /><Button title={t.retry} large onPress={week.retry} /></>
        : !week.report ? <Notice text={t.loading} large />
        : <Text style={styles.simpleBody}>{goal == null ? easy.weekUnavailable : easy.weekProgress
          .replace("{done}", n.format(week.report.current.totals.completed_workouts)).replace("{planned}", n.format(goal))}</Text>}
    </Screen>;
  }

  if (view !== "home" && !edit) return <HomeSettings model={{ ...model, id, status }} />;

  // nnkienn: điều hướng các cổng khởi tạo theo active_gate / workout_gate do backend tính sẵn
  const gate = workout ? (status.workout_gate ?? "ready") : (status.active_gate ?? "ready");
  if (gate === "verify_email") return <Screen>
    {verify ? <SignInForm initialMode="register" onSignedIn={finishSetup} checkingSession={busy} sessionError={error} />
      : <View style={styles.panel}>
        <CoachHeader title={t.verify} hint={t.coach.checkEmail} simple={simple} />
        <Button title={t.sendVerification} large={simple} onPress={() => setVerify(true)} />
      </View>}
  </Screen>;

  if (gate === "consent")
    return <CoachConsent id={id} version={status.consent_version} controller={status.data_controller} simple={simple} onSaved={finishSetup} />;
  if (edit === "profile" || gate === "profile")
    return <CoachProfile id={id} previous={status.health} options={status.options} today={model.profileToday}
      simple={simple} onSaved={finishSetup} />;
  if (edit === "screening" || gate === "screening")
    return <CoachScreening id={id} questions={status.options?.screening_questions} simple={simple} onSaved={finishSetup}
      confirmChange={simple && status.workout_gate !== "screening"} />;

  if (choosingGoal || gate === "starting_goal") {
    const labels = simple ? easy.startingGoal : t.startingGoal;
    return <Screen>
      <View style={styles.panel}>
        <Text accessibilityRole="header" style={styles.title}>{t.startingGoal.question}</Text>
        {!!error && <Notice text={error} alert large={simple} />}
        <Button title={labels.meal} large={simple} disabled={busy} onPress={() => saveStartingGoal("meal")} />
        <Button title={labels.training} large={simple} disabled={busy} onPress={() => saveStartingGoal("training")} />
      </View>
    </Screen>;
  }

  if (!workout) return <HomeOverview model={{ ...model, id, status }} />;

  if (gate === "stopped") return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{t.plan.stopped}</Text>
    {!!status.caution_advice && <Notice text={status.caution_advice} alert large={simple} />}
    <Button title={t.screening.repeat} large={simple} onPress={() => setEdit("screening")} />
  </View></Screen>;

  if (planReadFailed) return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{t.plan.title}</Text>
    <Notice text={error || t.setup.loadError} alert large={simple} />
    <Button title={busy ? t.loading : t.retry} large={simple} disabled={busy} onPress={load} />
  </View></Screen>;

  if (creating || (planReady && plan)) {
    return <PlanBuildStatus simple={simple} onOpen={plan ? () => setPlanReady(false) : undefined} />;
  }
  if (gate === "needs_plan" || !plan) return <PlanReview status={status} simple={simple} error={error} busy={busy}
    onCreate={() => generate(id)} onEdit={() => setEdit("profile")} />;
  return workout;
}
