"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiData, formatPlanDate, shiftCalendarDay, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { SimpleMealJournal } from "../components/simple-meal-journal";
import { NutritionSummary } from "../components/nutrition-summary";
import { MealJournal } from "../components/meal-journal";
import { WaterJournal } from "../components/water-journal";
import { WeightJournal } from "../components/weight-journal";
import { JournalCalendar } from "../components/journal-calendar";
import { DayNutritionNotice } from "../components/weekly-nutrition";
import { useJournalProfile } from "../use-journal-profile";
import { useMealCapture } from "../meal-capture";
import { HabitTreeStrip } from "@/modules/today/components/habit-tree";
import "../nutrition.css";

type NutritionStatus = components["schemas"]["NutritionDay"]["status"] | null | undefined;

// nnkienn: mở nhật ký theo chế độ của hồ sơ đã xác thực
export function JournalPage() {
  const { profile, today, error, retry } = useJournalProfile();
  if (profile?.ui_mode === "simple") return <SimpleMealJournal />;
  return <StandardJournal profileId={profile?.id} today={today} sessionError={error} retry={retry} />;
}

// nnkienn: dùng ngày hiện tại từ /profiles/me và tải dải ngày có log bằng một request /journal-days
function StandardJournal({ profileId, today, sessionError, retry }: {
  profileId?: string; today?: string; sessionError: string; retry: () => void;
}) {
  const { t, locale } = useFitCopy();
  const { photo } = useMealCapture();
  const [day, setDay] = useState<string>();
  const [mealLock, setMealLock] = useState<"busy" | "draft">();
  const [targetVersion, setTargetVersion] = useState(0);
  const picker = useRef<HTMLButtonElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarEnd, setCalendarEnd] = useState<string>();
  const [loggedDays, setLoggedDays] = useState<ReadonlySet<string>>(new Set());
  const [nutritionStatus, setNutritionStatus] = useState<NutritionStatus>();
  const [calendarError, setCalendarError] = useState("");
  const [logVersion, setLogVersion] = useState(0);
  const [entry, setEntry] = useState<"meal-entry" | "water-entry" | "weight-entry">();
  const selected = day ?? today;
  const end = calendarEnd ?? today;
  const first = end && shiftCalendarDay(end, -6);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const dayOfMonth = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });

  // nnkienn: di chuyển ngày được chọn và trượt dải 7 ngày khi ra ngoài khung hiện tại
  function pickDay(next: string) {
    if (mealLock || (today && next > today)) return;
    setDay(next);
    if (first && next < first) setCalendarEnd(shiftCalendarDay(next, 6));
    else if (end && next > end) setCalendarEnd(today && next > today ? today : next);
  }

  // nnkienn: làm mới dấu nhật ký sau khi ghi hoặc xóa bữa ăn hay nước uống
  const refreshCalendar = useCallback(() => setLogVersion(version => version + 1), []);

  useEffect(() => { setNutritionStatus(undefined); }, [selected]);

  useEffect(() => {
    if (!profileId || !first || !end) return;
    const controller = new AbortController();
    const { signal } = controller;
    setCalendarError("");
    void browserApi.GET("/profiles/{profile_id}/journal-days", {
      params: { path: { profile_id: profileId }, query: { start_day: first, end_day: end } }, signal,
    }).then(apiData).then(result => {
      if (!signal.aborted) setLoggedDays(new Set(result.days.filter(item => item.has_logs).map(item => item.day)));
    }).catch((failure: unknown) => {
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

  // nnkienn: trả tiêu điểm về nút lịch và chỉ đổi dải bảy ngày khi chọn ngày mới
  function closeCalendar(value?: string) {
    setCalendarOpen(false);
    picker.current?.focus();
    if (value && !mealLock) {
      setDay(value);
      setCalendarEnd(value);
    }
  }

  return <Shell appChrome navigation={profileId ? "journal" : undefined} screen="nutrition">
    <div className="fit-nutrition">
      <header className="fit-nutrition-header" onKeyDown={event => {
        if (calendarOpen && event.key === "Escape") closeCalendar();
      }}>
        <h1>{t.journal.title}</h1>
        {selected && <button type="button" ref={picker} className="secondary icon-button fit-nutrition-date-picker"
          aria-label={calendarOpen ? t.journal.cancel : t.journal.chooseDate} aria-expanded={calendarOpen}
          disabled={!!mealLock && !calendarOpen} onClick={() => calendarOpen ? closeCalendar() : setCalendarOpen(true)}>
          <NavIcon name={calendarOpen ? "close" : "calendar"} />
        </button>}
        {calendarOpen && selected && today && <div className="panel fit-nutrition-calendar">
          <JournalCalendar anchor={selected} today={today} onSelect={closeCalendar} />
        </div>}
      </header>
      {!calendarOpen && first && selected && <section className="fit-nutrition-strip" aria-label={t.journal.chooseDate}>
        <div className="fit-nutrition-strip-head">
          <div className="fit-nutrition-strip-date">
            <strong>{formatPlanDate(selected, locale)}</strong>
            {today && selected !== today && <button type="button" className="fit-nutrition-today-btn" disabled={!!mealLock}
              onClick={() => { setDay(today); setCalendarEnd(today); }}>{t.dashboard.today}</button>}
          </div>
          <div className="fit-nutrition-strip-nav">
            <button type="button" className="fit-strip-arrow" aria-label={t.journal.previousDay}
              disabled={!!mealLock} onClick={() => pickDay(shiftCalendarDay(selected, -1))}>
              <NavIcon name="back" />
            </button>
            <button type="button" className="fit-strip-arrow" aria-label={t.journal.nextDay}
              disabled={!!mealLock || selected === today} onClick={() => pickDay(shiftCalendarDay(selected, 1))}>
              <NavIcon name="forward" />
            </button>
          </div>
        </div>
        <div className="fit-nutrition-days" role="group" aria-label={t.journal.chooseDate}>
          {Array.from({ length: 7 }, (_, index) => shiftCalendarDay(first, index)).map(date => {
            const formatted = new Date(`${date}T00:00:00Z`);
            const logged = loggedDays.has(date);
            const isToday = date === today;
            const shortWeek = weekday.format(formatted).replace(/^Thứ\s+/i, "T");
            return <button key={date} type="button" aria-pressed={selected === date} disabled={!!mealLock}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${formatPlanDate(date, locale)}${logged ? `, ${t.journal.loggedDay}` : ""}`}
              data-logged={logged} data-today={isToday || undefined} onClick={() => setDay(date)}>
              <span>{shortWeek}</span>
              <time dateTime={date}>{dayOfMonth.format(formatted)}</time>
              <span className="fit-nutrition-day-dot" aria-hidden="true" />
            </button>;
          })}
        </div>
      </section>}
      {/* nnkienn: vườn nhỏ — chỉ ngày hôm nay mới chăm cây; tải lại sau mỗi lần ghi hoặc xoá bữa, nước */}
      {selected && selected === today && <HabitTreeStrip version={logVersion} />}
      {selected && selected !== today && <DayNutritionNotice status={nutritionStatus} />}
      {calendarError && <div className="actions"><Notice status="alert">{calendarError}</Notice>
        <button className="secondary" onClick={refreshCalendar}>{t.retry}</button></div>}
      {mealLock === "draft" && <Notice>{t.journal.discardMeal}</Notice>}
      {sessionError && <><Notice status="alert">{sessionError}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {!selected && !sessionError && <NutritionSummary title={t.journal.summary} compact loading />}
      {selected && <div className="fit-nutrition-day-content" key={selected}>
        <MealJournal day={selected} today={selected === today} targetVersion={targetVersion}
          onLockChange={setMealLock} onChange={refreshCalendar} onNutritionStatus={setNutritionStatus} />
        <aside className="fit-nutrition-aside" aria-label={`${t.dashboard.water}, ${t.journal.weight}`}>
          <div className="fit-nutrition-aside-sticky">
            <WaterJournal day={selected} onChange={refreshCalendar} />
            <WeightJournal day={selected} onWeightChange={() => setTargetVersion(version => version + 1)} />
          </div>
        </aside>
      </div>}
    </div>
  </Shell>;
}
