"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, formatPlanDate, shiftCalendarDay } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";
import { NutritionSummary } from "../components/nutrition-summary";
import { MealJournal } from "../components/meal-journal";
import { WaterJournal } from "../components/water-journal";
import { WeightJournal } from "../components/weight-journal";
import { useJournalProfile } from "../use-journal-profile";
import { useMealCapture } from "../meal-capture";
import "../nutrition.css";

// nnkienn: dùng ngày hiện tại do máy chủ xác định theo múi giờ của hồ sơ
export function JournalPage() {
  const { t, locale } = useFitCopy();
  const router = useRouter();
  const { profileId, error: sessionError, retry } = useJournalProfile();
  const { photo } = useMealCapture();
  const [today, setToday] = useState<string>();
  const [day, setDay] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [mealLock, setMealLock] = useState<"busy" | "draft">();
  const [targetVersion, setTargetVersion] = useState(0);
  const [section, setSection] = useState<"meal" | "water">("meal");
  const [entry, setEntry] = useState<"meal-entry" | "water-entry" | "weight-entry">();
  const selected = day ?? today;

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal }).then(apiData)
      .then(current => { if (!signal.aborted) setToday(current.day); }).catch((failure: unknown) => {
        if (signal.aborted) return;
        if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
        else setError(errorText(failure, t.error, t.offline));
      });
    return () => controller.abort();
  }, [attempt, profileId, router, t.error, t.offline]);

  useEffect(() => {
    // nnkienn: mở đúng phần trước khi đưa tiêu điểm tới lối tắt ghi nhật ký
    function selectEntry() {
      const hash = photo ? "meal-entry" : window.location.hash.slice(1);
      if (hash !== "meal-entry" && hash !== "water-entry" && hash !== "weight-entry") return;
      if (hash !== "weight-entry") setSection(hash === "meal-entry" ? "meal" : "water");
      setEntry(hash);
    }
    selectEntry();
    window.addEventListener("hashchange", selectEntry);
    return () => window.removeEventListener("hashchange", selectEntry);
  }, [photo]);

  useEffect(() => {
    if (!entry || !selected) return;
    const target = document.getElementById(entry);
    if (!target || target.closest("[hidden]")) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
    if (entry === "water-entry") {
      const form = target.querySelector("details");
      if (form) form.open = true;
    } else {
      target.querySelector<HTMLButtonElement>("[data-entry-open]")?.click();
    }
    setEntry(undefined);
  }, [entry, section, selected]);

  // nnkienn: nạp ngày mới khi người dùng xác nhận bộ lọc
  function selectDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("day");
    if (mealLock || typeof value !== "string" || !value || !today || value > today) return;
    const picker = event.currentTarget.closest("details");
    if (picker) {
      picker.open = false;
      picker.querySelector("summary")?.focus();
    }
    setDay(value);
  }

  return <Shell appChrome title={t.journal.title} navigation={profileId ? "journal" : undefined}>
    <div className="fit-nutrition">
      <header className="fit-nutrition-header">
        {!profileId && <h1>{t.journal.title}</h1>}
        {selected && <div className="fit-nutrition-calendar">
          <div className="fit-nutrition-day">
            <button type="button" className="icon-button" aria-label={t.journal.previousDay} disabled={!!mealLock}
              onClick={() => setDay(shiftCalendarDay(selected, -1))}>‹</button>
            <div aria-live="polite">
              {selected === today && <span>{t.dashboard.today}</span>}
              <time dateTime={selected}>{formatPlanDate(selected, locale)}</time>
            </div>
            <button type="button" className="icon-button" aria-label={t.journal.nextDay} disabled={!!mealLock || selected === today}
              onClick={() => setDay(shiftCalendarDay(selected, 1))}>›</button>
          </div>
          <details className="fit-nutrition-date-picker">
            <summary className="secondary" aria-label={t.journal.chooseDate}>
              <span className="fit-calendar-icon" aria-hidden="true" /><span className="fit-calendar-text">{t.journal.chooseDate}</span>
            </summary>
            <form className="flow" onSubmit={selectDay} key={selected}>
              <label>{t.journal.date}<input name="day" type="date" max={today} defaultValue={selected} required disabled={!!mealLock} /></label>
              <div className="actions">
                <button className="button" disabled={!!mealLock}>{t.journal.load}</button>
                {selected !== today && <button type="button" className="secondary" disabled={!!mealLock} onClick={() => setDay(undefined)}>{t.dashboard.today}</button>}
              </div>
            </form>
          </details>
        </div>}
      </header>
      {mealLock === "draft" && <Notice>{t.journal.discardMeal}</Notice>}
      {sessionError && <><Notice status="alert">{sessionError}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button></>}
      {!selected && !error && !sessionError && <NutritionSummary title={t.journal.summary} loading /> }
      {selected && <div className="fit-nutrition-day-content" key={selected}>
        <div className="fit-nutrition-grid">
          <div className="fit-nutrition-sections" role="group" aria-label={t.journal.title}>
            <button type="button" className="segment-button" aria-pressed={section === "meal"} aria-controls="meal-entry" onClick={() => setSection("meal")}>{t.journal.meals}</button>
            <button type="button" className="segment-button" aria-pressed={section === "water"} aria-controls="water-entry" onClick={() => setSection("water")}>{t.dashboard.water}</button>
          </div>
          <MealJournal day={selected} today={selected === today} targetVersion={targetVersion} onLockChange={setMealLock} mealsVisible={section === "meal"} />
          <div hidden={section !== "water"}><WaterJournal day={selected} /></div>
        </div>
        <WeightJournal day={selected} onWeightChange={() => setTargetVersion(version => version + 1)} />
      </div>}
    </div>
  </Shell>;
}
