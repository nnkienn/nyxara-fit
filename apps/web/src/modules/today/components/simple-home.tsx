"use client";

import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";
import { useEffect, useRef, useState } from "react";
import { simpleTodayChoices, todayAction, type components } from "@nyxara-fit/shared";
import { WeightJournal } from "@/modules/journal/components/weight-journal";
import { FreeActivity } from "@/modules/workout/components/free-activity";
import { Loading, Notice } from "@/components/layout/shell";
import { useActivityReport, weekProgressText } from "@/modules/journal/use-activity-report";
import { useTodayWorkout } from "@/modules/workout/use-today-workout";
import { useQuickWater } from "./dashboard";
import { HabitTreeCard, useHabitTree } from "./habit-tree";

// nnkienn: một lựa chọn, một nút mở và một nút tưới khi đủ việc
export function SimpleHome({ profileId, health }: { profileId: string; health: components["schemas"]["HealthStatus"] }) {
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { today, error } = useTodayWorkout(attempt);
  const { report, error: weekError, retry } = useActivityReport(profileId, "week");
  const progress = weekProgressText(easy.weekTotal, locale, report, health.health?.sessions_per_week);
  const { water, savingWater, waterError, waterSaveError, waterSaved, loadWater, logGlass } = useQuickWater(profileId);
  const habit = useHabitTree(`${today?.status}:${water?.total_ml}:${attempt}`);
  const caution = health.screening && health.screening.result !== "ok" && health.screening.advice;
  const activity = today && todayAction(t, today.status, true);
  const choices = { ...simpleTodayChoices(t, easy.settings, !activity && !error ? t.loading : today?.status === "no_plan" ? easy.makePlan : activity?.label),
    weight: t.dashboard.logWeight };
  const [choice, setChoice] = useState<keyof typeof choices>("workout");
  const [step, setStep] = useState<"water" | "activity" | "weight" | "home">("home");
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);

  // nnkienn: chỉ mở bước tạo lịch khi người dùng chọn buổi tập
  function open() {
    setSaved(false);
    if (choice === "water" || choice === "activity" || choice === "weight") setStep(choice);
    else if (choice === "settings") router.push("/account");
    else if (choice === "meal") router.push("/app/journal");
    else if (activity) router.push(activity.destination === "week" ? "/app/reports" : "/app/workout");
    else setAttempt(value => value + 1);
  }

  const day = today?.day ?? water?.day;
  if (step === "weight" && day) return <WeightJournal day={day} simple onBack={() => setStep("home")} />;

  return <div className="simple-home">
    <section className="flow simple-home-card">
      <h1 ref={heading} tabIndex={-1}>{step === "home" ? easy.home : choices[step]}</h1>
      {caution && <Notice status="alert">{caution}</Notice>}
      {step === "activity" && <FreeActivity simple back={() => setStep("home")} onChange={() => {
        habit.retry(); retry(); setSaved(true); setStep("home");
      }} />}
      {step === "water" && <>
        {waterSaved && <Notice>{t.dashboard.waterSaved}</Notice>}
        {(waterError || waterSaveError) && <Notice status="alert">{waterError || waterSaveError}</Notice>}
        {waterError ? <button className="button" onClick={() => loadWater()}>{t.retry}</button>
          : water ? <>
            <p>{t.dashboard.waterLogged} · {water.total_ml} {t.dashboard.milliliter}</p>
            <button className="button" disabled={savingWater} onClick={logGlass}>
              {t.dashboard.waterQuickAdd.replace("{amount}", String(water.glass_ml))}
            </button>
          </> : <Loading />}
        <button className="secondary" disabled={savingWater} onClick={() => setStep("home")}>{easy.back}</button>
      </>}
      {step === "home" && <>
        {saved && <Notice>{t.freeActivity.saved}</Notice>}
        {error && <Notice status="alert">{error}</Notice>}
        {activity && <p>{activity.hint}</p>}
        <fieldset aria-label={easy.home}>
          {(Object.keys(choices) as (keyof typeof choices)[]).map(key => <label key={key} className="check">
            <input type="radio" name="task" checked={choice === key} onChange={() => setChoice(key)} />
            {choices[key]}
          </label>)}
        </fieldset>
        <button className="button" onClick={open} disabled={choice === "weight" ? !day : choice === "workout" && !activity && !error}>
          {choices[choice]}
        </button>
      </>}
    </section>
    {step === "home" && <>
      <HabitTreeCard state={habit} active={activity?.active} caution={!!caution || today?.status === "stopped"} simple />
      <section className="simple-home-week">
        <h2>{easy.weekTitle}</h2>
        {progress ? <p className="fit-number">{progress}</p>
          : weekError ? <Notice status="alert">{weekError}</Notice>
          : report ? <p>{easy.weekUnavailable}</p> : <Loading lines={1} />}
      </section>
    </>}
  </div>;
}
