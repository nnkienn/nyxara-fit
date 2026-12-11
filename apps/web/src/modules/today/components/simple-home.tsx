"use client";

import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useState } from "react";
import { todayAction,type components } from "@nyxara-fit/shared";
import { Loading,Notice } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import { useActivityReport,weekProgressText } from "@/modules/journal/use-activity-report";
import { useTodayWorkout } from "@/modules/workout/use-today-workout";
import "@/modules/journal/nutrition.css";
import { HabitTreeCard, useHabitTree } from "./habit-tree";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];

// nnkienn: một việc hôm nay, một lối ghi bữa và một dòng tiến độ đọc được
export function SimpleHome({ profileId, health, plan }: { profileId: string; health: HealthStatus; plan: Plan }) {
  const { t, easy, locale } = useFitCopy();
  const [attempt, setAttempt] = useState(0);
  const { today, error } = useTodayWorkout(attempt, plan.revision);
  const { report, error: weekError } = useActivityReport(profileId, "week", undefined, plan.revision);
  const activity = today && todayAction(t, today.status);
  const progress = weekProgressText(easy.weekTotal, locale, report, health.health?.sessions_per_week);
  const habit = useHabitTree(`${today?.status}:${attempt}`);
  return <div className="simple-home">
    <section className="flow simple-home-card">
      <Image src={fitMascot} alt="" sizes="92px" priority />
      <h1 tabIndex={-1}>{easy.home}</h1>
      {health.screening?.result === "caution" && <Notice>{health.screening.advice}</Notice>}
      {activity ? <><p>{activity.hint}</p>
        <Link className="button" href={activity.destination === "week" ? "/app/reports" : "/app/workout"}>{activity.label}</Link>
      </> : error ? <><Notice status="alert">{error}</Notice>
        <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      </> : <Loading />}
      {/* nnkienn: vườn nhỏ — khi đủ việc, nút Tưới thay chỗ nút Ghi bữa để giữ tối đa hai nút */}
      {!habit.tree?.can_water && <Link className="secondary" href="/app/journal">{t.journal.logMeal}</Link>}
    </section>
    <HabitTreeCard state={habit} simple />
    <section className="simple-home-week">
      <h2>{easy.weekTitle}</h2>
      {progress ? <p className="fit-number">{progress}</p>
        : weekError ? <Notice status="alert">{weekError}</Notice>
        : report ? <p>{easy.weekUnavailable}</p> : <Loading lines={1} />}
    </section>
  </div>;
}
