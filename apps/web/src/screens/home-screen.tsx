"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiData, FitApiError, standard as t, type components } from "@nyxara-fit/shared";
import { AuthPanel } from "../features/auth/auth-panel";
import { browserApi, errorText } from "../api/browser-api";
import { ConsentForm, ProfileForm, ScreeningForm } from "../features/health/health-forms";
import { Notice, Shell } from "../ui/shell";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type Targets = components["schemas"]["Targets"];

const dateFormat = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

// nnkienn: hiển thị ngày địa phương mà không đổi sang múi giờ trình duyệt
function labelDate(value: string) {
  return dateFormat.format(new Date(value + "T00:00:00Z"));
}

// nnkienn: xem mục tiêu đã tính và các buổi theo thứ tự API cung cấp
function Week({ plan, targets }: { plan: Plan; targets?: Targets }) {
  return <>
    <section className="week-head">
      <div><h1>{t.plan.title}</h1><p>{t.plan.from} {labelDate(plan.week_start)}</p></div>
      {targets && <dl className="metrics" aria-label={t.plan.targets}>
        <div><dt>{t.plan.calories}</dt><dd>{targets.calories} <small>{t.plan.calorieUnit}</small></dd></div>
        <div><dt>{t.plan.protein}</dt><dd>{targets.protein_g} <small>{t.plan.gram}</small></dd></div>
        <div><dt>{t.plan.fat}</dt><dd>{targets.fat_g} <small>{t.plan.gram}</small></dd></div>
        <div><dt>{t.plan.carbs}</dt><dd>{targets.carb_g} <small>{t.plan.gram}</small></dd></div>
      </dl>}
    </section>
    <div className="week-grid">
      {plan.sessions.map((session) => <section key={session.day} className="panel session">
        <h2>{t.plan.session} <span>{labelDate(session.day)}</span></h2>
        <ul>{session.items.map((item, index) => <li key={`${item.pattern}-${index}`}>
          <p className="pattern">{t.plan.patterns[item.pattern]}</p>
          {item.exercise_id ? <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}`}>{item.name_vi}</Link> : null}
          <p>{item.explanation}</p>
        </li>)}</ul>
      </section>)}
    </div>
  </>;
}

// nnkienn: điều phối các bước được chỉ định bởi API và lộ trình tuần
export default function FitPage() {
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<HealthStatus>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [targets, setTargets] = useState<Targets>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<"profile" | "screening">();
  const [verify, setVerify] = useState(false);

  // nnkienn: tải lại trạng thái và dữ liệu theo phiên hiện tại
  async function load() {
    setBusy(true);
    setError("");
    try {
      const me = apiData(await browserApi.GET("/profiles/me"));
      setId(me.id);
      const params = { path: { profile_id: me.id } };
      const health = apiData(await browserApi.GET("/profiles/{profile_id}/health", { params }));
      setStatus(health);
      setEdit(undefined);
      setVerify(false);
      if (health.stage === "ready") {
        const current = apiData(await browserApi.GET("/plans/{profile_id}", { params }));
        setPlan(current);
        setTargets(current ? apiData(await browserApi.GET("/targets/{profile_id}", { params })) : undefined);
      } else {
        setPlan(null);
        setTargets(undefined);
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        setId(undefined); setStatus(undefined); setPlan(null); setTargets(undefined);
      } else {
        setError(errorText(failure, t.error));
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  // nnkienn: đề nghị backend tạo kế hoạch có sàng lọc
  async function generate(profileId: string) {
    setBusy(true);
    setError("");
    try {
      const params = { path: { profile_id: profileId } };
      setPlan(apiData(await browserApi.POST("/plans/{profile_id}", { params })));
      setTargets(apiData(await browserApi.GET("/targets/{profile_id}", { params })));
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: thu hồi phiên cookie và xoá dữ liệu khỏi màn hình
  async function logout() {
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/logout"));
      setId(undefined); setStatus(undefined); setPlan(null); setTargets(undefined); setVerify(false);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!id || !status) {
    body = busy ? <Notice>{t.loading}</Notice>
      : error ? <section className="panel flow"><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></section>
      : <AuthPanel signedIn={load} />;
  } else if (status.stage === "verify_email") {
    body = verify ? <AuthPanel signedIn={load} initialMode="register" />
      : <section className="panel narrow flow"><h1>{t.verify}</h1><p>{t.verificationRequired}</p>
        <button className="button" onClick={() => setVerify(true)}>{t.sendVerification}</button></section>;
  } else if (status.stage === "consent") {
    body = <ConsentForm id={id} version={status.consent_version} onSaved={load} />;
  } else if (status.stage === "profile" || edit === "profile") {
    body = <ProfileForm id={id} previous={status.health} onSaved={load} />;
  } else if (status.stage === "screening" || edit === "screening") {
    body = <ScreeningForm id={id} onSaved={load} />;
  } else {
    body = <div className="flow">
      {status.screening && <Notice status={status.stage === "stopped" ? "alert" : "status"}>{status.screening.advice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {status.stage === "stopped"
        ? <section className="panel flow"><h1>{t.plan.stopped}</h1><button className="button" onClick={() => setEdit("screening")}>{t.screening.repeat}</button></section>
        : plan ? <Week plan={plan} targets={targets} /> : <section className="panel flow">
          <h1>{t.plan.title}</h1><p>{t.plan.empty}</p>
          <button className="button" disabled={busy} onClick={() => generate(id)}>{busy ? t.loading : t.plan.create}</button>
        </section>}
      {status.stage === "ready" && <div className="actions">
        <button className="secondary" disabled={busy} onClick={() => setEdit("profile")}>{t.profileForm.edit}</button>
        <button className="secondary" disabled={busy} onClick={() => setEdit("screening")}>{t.screening.repeat}</button>
      </div>}
    </div>;
  }
  return <Shell actions={id && <button className="secondary" disabled={busy} onClick={logout}>{t.logout}</button>}>{body}</Shell>;
}
