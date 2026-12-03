"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";

import { ExerciseQuestions } from "./exercise-questions";

type Detail = components["schemas"]["ExerciseDetail"];

// nnkienn: hướng dẫn hiển thị đúng ảnh, nguồn và video đã duyệt của bài
export function ExercisePage({ id }: { id: string }) {
  const { t } = useFitCopy();
  const [guide, setGuide] = useState<Detail>();
  const [error, setError] = useState("");
  const [simpleMode, setSimpleMode] = useState(false);

  useEffect(() => {
    let active = true;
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
  }, [id]);

  return <Shell simple={simpleMode}>
    <Link className="back" href="/app">{t.back}</Link>
    {error && <Notice status="alert">{error}</Notice>}
    {!error && !guide && <Notice>{t.loading}</Notice>}
    {guide && <article className="panel guide">
      <div className="guide-image">
        <img src={`/api${guide.image_url}`} alt={`${t.guide.illustration} ${guide.name_vi}`} loading="lazy" />
        {guide.image_credit && <small>
          <a href={guide.image_credit.source} target="_blank" rel="noreferrer">{guide.image_credit.author}</a>
          {" · "}<a href={guide.image_credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a>
        </small>}
      </div>
      <div className="flow">
        <h1>{guide.name_vi}</h1>
        <section><h2>{t.guide.steps}</h2><ol>{guide.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section>
        <section className="notice"><h2>{t.guide.mistake}</h2><p>{guide.common_mistake}</p></section>
        {guide.video_url && <a className="button" href={guide.video_url} target="_blank" rel="noreferrer">{t.guide.video}</a>}
      </div>
    </article>}
    {guide && !simpleMode && <div style={{ marginTop: "1rem" }}><ExerciseQuestions key={id} exerciseId={id} /></div>}
  </Shell>;
}
