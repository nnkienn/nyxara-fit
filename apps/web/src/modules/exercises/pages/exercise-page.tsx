"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useEffect, useRef, useState } from "react";
import { useExerciseHistory } from "../../workout/session-tools";
import { resultLabel } from "../../../../../../packages/shared/src/copy/workout";
import { apiData, formatPlanDate, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice, Shell } from "@/components/layout/shell";

import { ExerciseQuestions } from "./exercise-questions";

type Detail = components["schemas"]["ExerciseDetail"];

// nnkienn: hướng dẫn hiển thị đúng ảnh, nguồn và video đã duyệt của bài
export function ExercisePage({ id, fromWorkout }: { id: string; fromWorkout: boolean }) {
  const { t, easy, locale } = useFitCopy();
  const title = useRef<HTMLHeadingElement>(null);
  const [guide, setGuide] = useState<Detail>();
  const history = useExerciseHistory(browserApi, id);
  const { data, open } = history;
  const record = open && data ? data.personal_record : guide?.personal_record;
  const copy = t.workout;
  const number = new Intl.NumberFormat(locale);
  const [error, setError] = useState("");
  const [simpleMode, setSimpleMode] = useState(false);
  const estimate = simpleMode ? easy.workout.estimate : copy.metrics.estimated_1rm;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setGuide(undefined);
    setError("");
    Promise.all([
      browserApi.GET("/profiles/me"),
      browserApi.GET("/exercises/{exercise_id}", { params: { path: { exercise_id: id } } }),
    ]).then(([profile, result]) => {
      if (!active) return;
      setSimpleMode(apiData(profile).ui_mode === "simple");
      setGuide(apiData(result));
    })
      .catch((failure: unknown) => { if (active) setError(errorText(failure, t.error)); });
    return () => { active = false; };
  }, [id, attempt, t.error]);

  useEffect(() => {
    if (!guide) return;
    const previousTitle = document.title;
    document.title = `${guide.name_vi} | ${t.brand}`;
    title.current?.focus();
    return () => { document.title = previousTitle; };
  }, [guide, t.brand]);

  return <Shell simple={simpleMode}>
    <Link className="back" href={fromWorkout ? "/app/workout" : "/app"}>{simpleMode ? easy.back : t.back}</Link>
    {error && <div className="flow">
      <Notice status="alert">{error}</Notice>
      <button type="button" className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
    </div>}
    {!error && !guide && <Loading />}
    {guide && <article className={open ? "panel" : "panel guide"}>
      {!open && <div className="guide-image">
        <img src={`/api${guide.image_url}`} alt={`${t.guide.illustration} ${guide.name_vi}`} loading="lazy" />
        {guide.image_credit && <small>
          <a href={guide.image_credit.source} target="_blank" rel="noreferrer">{guide.image_credit.author}</a>
          {" "}<a href={guide.image_credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a>
        </small>}
      </div>}
      <div className="flow">
        <h1 ref={title} tabIndex={-1}>{guide.name_vi}</h1>
        {record && <p>{copy.personalRecord} · {resultLabel(t, number, record)} · {formatPlanDate(record.day, locale)}</p>}
        <button className="secondary" aria-expanded={open} onClick={() => history.setOpen(!open)}>
          {open ? t.guide.steps : copy.progressTitle}
        </button>
        {open ? <section className="flow" aria-live="polite">
          <h2>{copy.progressPeriod}</h2>
          {history.error ? <Notice status="alert">{t.error}</Notice> : !data ? <Loading />
            : !data.points.length ? <p>{copy.progressEmpty}</p> : <>
            <strong>{data.metric === "estimated_1rm" ? estimate : copy.metrics[data.metric]}</strong>
            <svg viewBox="0 0 320 120" width="100%" aria-hidden="true">
              {[10, 60, 110].map(y => <path key={y} d={`M10 ${y}H310`} stroke="currentColor" opacity=".18" />)}
              <polyline points={history.line} fill="none" stroke="var(--fit-primaryStrong)" strokeWidth="3" strokeLinejoin="round" />
              {history.dots.map(({ x, y }, i) => <circle key={i} cx={x} cy={y} r="4" fill="var(--fit-primaryStrong)" />)}
            </svg>
            {data.metric === "estimated_1rm" && <p>{simpleMode ? easy.workout.estimateNote : copy.estimateNote}</p>}
            <table style={{ width: "100%", tableLayout: "fixed", overflowWrap: "anywhere", fontSize: "inherit" }}>
              <thead><tr><th scope="col">{copy.progressDay}</th><th scope="col">{copy.progressBest}</th>
                {data.metric === "estimated_1rm" && <th scope="col">{estimate}</th>}</tr></thead>
              <tbody>{data.points.map(point => <tr key={point.day}>
                <th scope="row">{formatPlanDate(point.day, locale)}</th>
                <td>{resultLabel(t, number, point)}</td>
                {point.estimated_1rm != null && <td>{number.format(point.estimated_1rm)}</td>}
              </tr>)}</tbody>
            </table>
          </>}
        </section> : <>
        <section><h2>{t.guide.steps}</h2><ol>{guide.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section>
        <section className="notice"><h2>{t.guide.mistake}</h2><p>{guide.common_mistake}</p></section>
        {!simpleMode && guide.video_url && <a className="button" href={guide.video_url} target="_blank" rel="noreferrer">{t.guide.video}</a>}
        </>}
      </div>
    </article>}
    {guide && !open && !simpleMode && <div style={{ marginTop: "1rem" }}><ExerciseQuestions key={id} exerciseId={id} /></div>}
  </Shell>;
}
