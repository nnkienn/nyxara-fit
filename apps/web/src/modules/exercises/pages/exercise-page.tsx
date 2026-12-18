"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useEffect, useRef, useState } from "react";
import { useExerciseHistory } from "../../workout/session-tools";
import { apiData, exerciseGuideCopy, formatPlanDate, resultLabel, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, NavIcon, Notice, Shell } from "@/components/layout/shell";

import { ExerciseQuestions } from "./exercise-questions";
import "../exercise.css";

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

  const localizedGuide = guide && exerciseGuideCopy(locale, guide);

  useEffect(() => {
    if (!localizedGuide) return;
    const previousTitle = document.title;
    document.title = `${localizedGuide.name} | ${t.brand}`;
    title.current?.focus();
    return () => { document.title = previousTitle; };
  }, [localizedGuide, t.brand]);

  const backHref = fromWorkout ? "/app/workout" : "/app";

  if (simpleMode) {
    return <Shell simple>
      <Link className="back" href={backHref}>{easy.back}</Link>
      {error && <div className="flow">
        <Notice status="alert">{error}</Notice>
        <button type="button" className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      </div>}
      {!error && !guide && <Loading />}
      {guide && localizedGuide && <article className={open ? "panel" : "panel guide"}>
        {!open && <div className="guide-image">
          <img src={`/api${guide.image_url}`} alt={`${t.guide.illustration} ${localizedGuide.name}`} loading="lazy" />
          {guide.image_credit && <small>
            <a href={guide.image_credit.source} target="_blank" rel="noreferrer">{guide.image_credit.author}</a>
            {" "}<a href={guide.image_credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a>
          </small>}
        </div>}
        <div className="flow">
          <h1 ref={title} tabIndex={-1}>{localizedGuide.name}</h1>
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
              {data.metric === "estimated_1rm" && <p>{easy.workout.estimateNote}</p>}
              <table className="fit-exercise-table">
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
            <section><h2>{t.guide.steps}</h2><ol>{localizedGuide.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section>
            <section className="notice"><h2>{t.guide.mistake}</h2><p>{localizedGuide.common_mistake}</p></section>
          </>}
        </div>
      </article>}
    </Shell>;
  }

  return <Shell appChrome navigation="workout">
    <div className="fit-exercise-page">
      <Link className="fit-exercise-back" href={backHref}>
        <NavIcon name="back" /><span>{t.back}</span>
      </Link>
      {error && <div className="flow">
        <Notice status="alert">{error}</Notice>
        <button type="button" className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      </div>}
      {!error && !guide && <Loading />}
      {guide && localizedGuide && <div className="fit-exercise-layout">
        <aside className="fit-exercise-media">
          <div className="fit-exercise-stage">
            <img src={`/api${guide.image_url}`} alt={`${t.guide.illustration} ${localizedGuide.name}`} loading="lazy" />
          </div>
          {guide.image_credit && <div className="fit-exercise-credit">
            <a href={guide.image_credit.source} target="_blank" rel="noreferrer">{guide.image_credit.author}</a>
            <a href={guide.image_credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a>
          </div>}
          {guide.video_url && <a className="button fit-exercise-video" href={guide.video_url} target="_blank" rel="noreferrer">
            <NavIcon name="play" /><span>{t.guide.video}</span>
          </a>}
        </aside>

        <div className="fit-exercise-content">
          <header className="fit-exercise-header">
            <h1 ref={title} tabIndex={-1}>{localizedGuide.name}</h1>
            {record && <p className="fit-exercise-pr">
              <NavIcon name="flame" />
              <strong>{copy.personalRecord}</strong>
              <span>{resultLabel(t, number, record)}</span>
              <time dateTime={record.day}>· {formatPlanDate(record.day, locale)}</time>
            </p>}
            <div className="fit-exercise-tabs" role="tablist" aria-label={localizedGuide.name}>
              <button type="button" role="tab" className="fit-exercise-tab" aria-selected={!open}
                onClick={() => history.setOpen(false)}>
                <NavIcon name="workout" /><span>{t.guide.steps}</span>
              </button>
              <button type="button" role="tab" className="fit-exercise-tab" aria-selected={open}
                onClick={() => history.setOpen(true)}>
                <NavIcon name="history" /><span>{copy.progressTitle}</span>
              </button>
            </div>
          </header>

          {open ? <section className="fit-exercise-card" role="tabpanel" aria-live="polite">
            <header className="fit-exercise-card-head">
              <h2>{copy.progressPeriod}</h2>
              {data && <span className="fit-exercise-pill">
                {data.metric === "estimated_1rm" ? estimate : copy.metrics[data.metric]}
              </span>}
            </header>
            {history.error ? <Notice status="alert">{t.error}</Notice> : !data ? <Loading />
              : !data.points.length ? <div className="fit-exercise-empty">
                <span className="fit-exercise-empty-icon" aria-hidden="true"><NavIcon name="history" /></span>
                <p>{copy.progressEmpty}</p>
              </div> : <>
                <div className="fit-exercise-chart-box" aria-hidden="true">
                  <svg viewBox="0 0 320 120">
                    {[16, 60, 104].map(y => <path key={y} d={`M10 ${y}H310`} stroke="var(--fit-border)" strokeWidth="1" strokeDasharray="4 4" />)}
                    <polyline points={history.line} fill="none" stroke="var(--fit-primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                    {history.dots.map(({ x, y }, i) => <circle key={i} cx={x} cy={y} r="4.5" fill="var(--fit-primary)" stroke="var(--fit-surface)" strokeWidth="2" />)}
                  </svg>
                </div>
                {data.metric === "estimated_1rm" && <p className="fit-exercise-note">{copy.estimateNote}</p>}
                <table className="fit-exercise-table">
                  <thead><tr>
                    <th scope="col">{copy.progressDay}</th>
                    <th scope="col">{copy.progressBest}</th>
                    {data.metric === "estimated_1rm" && <th scope="col">{estimate}</th>}
                  </tr></thead>
                  <tbody>{data.points.map(point => <tr key={point.day}>
                    <th scope="row">{formatPlanDate(point.day, locale)}</th>
                    <td>{resultLabel(t, number, point)}</td>
                    {point.estimated_1rm != null && <td>{number.format(point.estimated_1rm)}</td>}
                  </tr>)}</tbody>
                </table>
              </>}
          </section> : <>
            <section className="fit-exercise-card" role="tabpanel">
              <header className="fit-exercise-card-head">
                <h2>{t.guide.steps}</h2>
                <span className="fit-exercise-pill">{number.format(localizedGuide.steps.length)}</span>
              </header>
              <ol className="fit-exercise-steps">
                {localizedGuide.steps.map((step, index) => <li className="fit-exercise-step" key={index}>
                  <span className="fit-exercise-step-num" aria-hidden="true">{number.format(index + 1)}</span>
                  <p>{step}</p>
                </li>)}
              </ol>
            </section>

            <section className="fit-exercise-mistake">
              <span className="fit-exercise-mistake-icon" aria-hidden="true"><NavIcon name="eye" /></span>
              <div>
                <h2>{t.guide.mistake}</h2>
                <p>{localizedGuide.common_mistake}</p>
              </div>
            </section>

            <ExerciseQuestions key={id} exerciseId={id} />
          </>}
        </div>
      </div>}
    </div>
  </Shell>;
}
