"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, formatPlanDate, shiftCalendarDay } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";
import { SimpleMealJournal } from "../components/simple-meal-journal";
import { NutritionSummary } from "../components/nutrition-summary";
import { MealJournal } from "../components/meal-journal";
import { WaterJournal } from "../components/water-journal";
import { WeightJournal } from "../components/weight-journal";
import { JournalSwitch } from "../components/journal-switch";
import { DayNutritionNotice } from "../components/weekly-nutrition";
import { loadActivityReport } from "../use-activity-report";
import { useJournalProfile } from "../use-journal-profile";
import { useMealCapture } from "../meal-capture";
import { HabitTreeStrip } from "@/modules/today/components/habit-tree";
import "../nutrition.css";

// nnkienn: mở nhật ký theo chế độ của hồ sơ đã xác thực
export function JournalPage() {
  const { profile, error, retry } = useJournalProfile();
  if (profile?.ui_mode === "simple") return <SimpleMealJournal />;
  return <StandardJournal profileId={profile?.id} sessionError={error} retry={retry} />;
}

// nnkienn: dùng ngày hiện tại do máy chủ xác định theo múi giờ của hồ sơ
function StandardJournal({ profileId, sessionError, retry }: { profileId?: string; sessionError: string; retry: () => void }) {
  const { t, locale } = useFitCopy();
  const router = useRouter();
  const { photo } = useMealCapture();
  const [today, setToday] = useState<string>();
  const [day, setDay] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [mealLock, setMealLock] = useState<"busy" | "draft">();
  const [targetVersion, setTargetVersion] = useState(0);
  const [calendarEnd, setCalendarEnd] = useState<string>();
  const [loggedDays, setLoggedDays] = useState<ReadonlySet<string>>(new Set());
  const [calendarError, setCalendarError] = useState("");
  const [logVersion, setLogVersion] = useState(0);
  const [entry, setEntry] = useState<"meal-entry" | "water-entry" | "weight-entry">();
  const selected = day ?? today;
  const end = calendarEnd ?? today;
  const first = end && shiftCalendarDay(end, -6);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const dayOfMonth = new Intl.DateTimeFormat(locale, { day: "2-digit", timeZone: "UTC" });

  // nnkienn: làm mới dấu nhật ký sau khi ghi hoặc xóa bữa ăn hay nước uống
  const refreshCalendar = useCallback(() => setLogVersion(version => version + 1), []);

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
    if (!profileId || !first || !end) return;
    const controller = new AbortController();
    const { signal } = controller;
    setCalendarError("");
    void (async () => {
      const report = await loadActivityReport(profileId, "week", end, signal);
      const previous = first < report.current.start_day
        ? await loadActivityReport(profileId, "week", first, signal) : undefined;
      if (!signal.aborted) setLoggedDays(new Set([...(previous?.days ?? []), ...report.days]
        .filter(({ nutrition }) => nutrition && ((nutrition.confirmed_meals ?? 0) > 0 || (nutrition.water_entries ?? 0) > 0))
        .map(item => item.day)));
    })().catch((failure: unknown) => {
      if (!signal.aborted) setCalendarError(errorText(failure, t.journal.calendarLoadError, t.offline));
    });
    return () => controller.abort();
  }, [end, first, logVersion, profileId, t.journal.calendarLoadError, t.offline]);

  useEffect(() => {
    // nnkienn: mở đúng phần trước khi đưa tiêu điểm tới lối tắt ghi nhật ký
    function selectEntry() {
      const hash = photo ? "meal-entry" : window.location.hash.slice(1);
      if (hash !== "meal-entry" && hash !== "water-entry" && hash !== "weight-entry") return;
      setEntry(hash);
    }
    selectEntry();
    window.addEventListener("hashchange", selectEntry);
    return () => window.removeEventListener("hashchange", selectEntry);
  }, [photo]);

  useEffect(() => {
    if (!entry || !selected) return;
    const target = document.getElementById(entry);
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
    target.querySelector<HTMLButtonElement>("[data-entry-open]")?.click();
    setEntry(undefined);
  }, [entry, selected]);

  // nnkienn: nạp ngày mới khi người dùng xác nhận bộ lọc
  function selectDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("day");
    if (mealLock || typeof value !== "string" || !value || !today || value > today) return;
    showDay(value, event.currentTarget);
  }

  // nnkienn: đặt lại dải bảy ngày khi chọn mốc qua lịch
  function showDay(value: string, form: HTMLFormElement) {
    const picker = form.closest("details");
    if (picker) {
      picker.open = false;
      picker.querySelector("summary")?.focus();
    }
    setDay(value);
    setCalendarEnd(value);
  }

  return <Shell appChrome navigation={profileId ? "journal" : undefined} screen="nutrition">
    <div className="fit-nutrition">
      <header className="fit-nutrition-header">
        <h1>{t.journal.title}</h1>
        {selected &&
          <details className="fit-nutrition-date-picker">
            <summary className="secondary icon-button" aria-label={t.journal.chooseDate}>
              <NavIcon name="calendar" />
            </summary>
            <form className="flow" onSubmit={selectDay} key={selected}>
              <label>{t.journal.date}<input name="day" type="date" max={today} defaultValue={selected} required disabled={!!mealLock} /></label>
              <div className="actions">
                <button className="button" disabled={!!mealLock}>{t.journal.load}</button>
                {selected !== today && <button type="button" className="secondary" disabled={!!mealLock} onClick={event => {
                  if (today && event.currentTarget.form) showDay(today, event.currentTarget.form);
                }}>{t.dashboard.today}</button>}
              </div>
            </form>
          </details>}
      </header>
      <JournalSwitch current="journal" />
      {first && <div className="fit-nutrition-days" role="group" aria-label={t.journal.chooseDate}>
        {Array.from({ length: 7 }, (_, index) => shiftCalendarDay(first, index)).map(date => {
          const formatted = new Date(`${date}T00:00:00Z`);
          const logged = loggedDays.has(date);
          return <button key={date} type="button" aria-pressed={selected === date} disabled={!!mealLock}
            aria-label={`${formatPlanDate(date, locale)}${logged ? `, ${t.journal.loggedDay}` : ""}`}
            data-logged={logged} onClick={() => setDay(date)}>
            <span>{weekday.format(formatted)}</span><time dateTime={date}>{dayOfMonth.format(formatted)}</time>
            <span className="fit-nutrition-day-dot" aria-hidden="true" />
          </button>;
        })}
      </div>}
      {/* nnkienn: vườn nhỏ — chỉ ngày hôm nay mới chăm cây; tải lại sau mỗi lần ghi hoặc xoá bữa, nước */}
      {selected && selected === today && <HabitTreeStrip version={logVersion} />}
      {calendarError && <div className="actions"><Notice status="alert">{calendarError}</Notice>
        <button className="secondary" onClick={refreshCalendar}>{t.retry}</button></div>}
      {mealLock === "draft" && <Notice>{t.journal.discardMeal}</Notice>}
      {sessionError && <><Notice status="alert">{sessionError}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button></>}
      {!selected && !error && !sessionError && <NutritionSummary title={t.journal.summary} compact loading /> }
      {selected && <div className="fit-nutrition-day-content" key={selected}>
        {selected !== today && profileId && <DayNutritionNotice key={logVersion} profileId={profileId} day={selected} />}
        <div className="fit-nutrition-grid">
          <MealJournal day={selected} today={selected === today} targetVersion={targetVersion} onLockChange={setMealLock} onChange={refreshCalendar} />
          <WaterJournal day={selected} onChange={refreshCalendar} />
        </div>
        <WeightJournal day={selected} onWeightChange={() => setTargetVersion(version => version + 1)} />
      </div>}
    </div>
  </Shell>;
}
