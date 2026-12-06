"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, formatPlanDate } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { MealJournal } from "../components/meal-journal";
import { WaterJournal } from "../components/water-journal";
import { WeightJournal } from "../components/weight-journal";
import { useJournalProfile } from "../use-journal-profile";

// nnkienn: dùng ngày hiện tại do máy chủ xác định theo múi giờ của hồ sơ
export function JournalPage() {
  const { t, locale } = useFitCopy();
  const router = useRouter();
  const { profileId, error: sessionError, retry } = useJournalProfile();
  const [today, setToday] = useState<string>();
  const [day, setDay] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal }).then(apiData)
      .then(current => { if (!signal.aborted) setToday(current.day); }).catch((failure: unknown) => {
        if (signal.aborted) return;
        if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
        else setError(errorText(failure, t.error));
      });
    return () => controller.abort();
  }, [attempt, profileId, router, t.error]);

  // nnkienn: nạp ngày mới khi người dùng xác nhận bộ lọc
  function selectDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDay(String(new FormData(event.currentTarget).get("day")));
  }

  const selected = day ?? today;
  return <Shell appChrome navigation={today ? "journal" : undefined}>
    <div className="flow fit-journal">
      <header className="fit-settings-heading">
        <h1>{t.journal.title}</h1><p>{t.journal.description}</p>
      </header>
      {sessionError && <><Notice status="alert">{sessionError}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button></>}
      {!selected && !error && !sessionError && <Notice>{t.loading}</Notice>}
      {selected && <>
        <div className="fit-journal-bar">
          <form className="actions" onSubmit={selectDay}>
            <label>{t.journal.date}<input name="day" type="date" max={today} defaultValue={selected} required /></label>
            <button className="secondary">{t.journal.load}</button>
          </form>
          <Link className="secondary" href="/app/reports">{t.journal.reports}</Link>
        </div>
        <h2>{formatPlanDate(selected, locale)}</h2>
        <div className="fit-journal-grid" key={selected}>
          <MealJournal day={selected} today={selected === today} />
          <div className="flow"><WaterJournal day={selected} /><WeightJournal day={selected} /></div>
        </div>
      </>}
    </div>
  </Shell>;
}
