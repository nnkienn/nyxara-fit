"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiData, FitApiError, simple as easy, standard as t, type components } from "@nyxara-fit/shared";
import { ExerciseQuestions } from "@/modules/exercises/pages/exercise-questions";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { browserApi, errorText } from "@/client/api";
import { ConsentForm, ProfileForm, ScreeningForm } from "@/modules/health/components/health-forms";
import { Notice, Shell } from "@/components/layout/shell";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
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
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("standard");
  const [view, setView] = useState<"home" | "settings" | "today">("home");
  const [step, setStep] = useState(0);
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
      const entry = apiData(await browserApi.GET("/auth/session"));
      if (entry.destination !== "/app") {
        router.replace(entry.destination);
        return;
      }
      const me = apiData(await browserApi.GET("/profiles/me"));
      setId(me.id);
      setMode(me.ui_mode);
      const params = { path: { profile_id: me.id } };
      const health = apiData(await browserApi.GET("/profiles/{profile_id}/health", { params }));
      setStatus(health);
      setEdit(undefined);
      setVerify(false);
      if (health.stage === "ready") {
        const current = apiData(await browserApi.GET("/plans/{profile_id}", { params }));
        setPlan(current);
        setTargets(current && me.ui_mode === "standard" ? apiData(await browserApi.GET("/targets/{profile_id}", { params })) : undefined);
      } else {
        setPlan(null);
        setTargets(undefined);
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        router.replace("/login");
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
      if (mode === "standard") setTargets(apiData(await browserApi.GET("/targets/{profile_id}", { params })));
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
      router.replace("/");
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: lưu cách hiển thị vào hồ sơ để web và app dùng cùng lựa chọn
  async function changeMode(profileId: string) {
    if (!window.confirm(t.entry.confirmMode)) return;
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.PATCH("/profiles/{profile_id}", {
        params: { path: { profile_id: profileId } },
        body: { ui_mode: mode === "simple" ? "standard" : "simple" },
      }));
      setView("home");
      await load();
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  const isSimple = mode === "simple";
  const items = plan?.today_session?.items ?? [];
  const item = items[step];
  let body;
  if (!id || !status) {
    body = busy ? <Notice>{t.loading}</Notice>
      : error ? <section className="panel flow"><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></section>
      : <Notice>{t.loading}</Notice>;
  } else if (view === "settings") {
    body = <section className="panel narrow flow">
      <h1>{easy.settings}</h1>
      {error && <Notice status="alert">{error}</Notice>}
      <p>{isSimple ? t.entry.simple : t.entry.standard}</p>
      {!isSimple && status.recommended_ui_mode === "simple" && <p>{t.entry.recommendedSimple}</p>}
      <button className="button" disabled={busy} onClick={() => changeMode(id)}>{t.entry.changeMode}</button>
      <Link className="secondary" href="/account/security">{t.security.title}</Link>
    </section>;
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
  } else if (isSimple && status.stage === "ready" && !edit) {
    body = <section className="panel narrow flow">
      <h1>{view === "today" && item ? item.name_vi : easy.home}</h1>
      {status.screening?.result === "caution" && <Notice>{status.screening.advice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {view === "today" && item?.exercise_id ? <>
        <p>{item.explanation}</p>
        <Link className="button" href={`/exercises/${encodeURIComponent(item.exercise_id)}`}>{t.exercise}</Link>
        <button className="secondary" onClick={() => {
          if (step + 1 < items.length) setStep(step + 1);
          else setView("home");
        }}>{step + 1 < items.length ? easy.nextExercise : easy.done}</button>
      </> : <>
        {!plan ? <>
          <p>{easy.noPlan}</p>
          <button className="button" disabled={busy} onClick={() => generate(id)}>{busy ? t.loading : easy.makePlan}</button>
        </> : items.length ? <button className="button" onClick={() => { setStep(0); setView("today"); }}>{easy.start}</button>
          : <p>{plan.today_session ? easy.noExercise : easy.rest}</p>}
        <button className="secondary" onClick={() => setView("settings")}>{easy.settings}</button>
      </>}
    </section>;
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
      {status.stage === "ready" && <ExerciseQuestions />}
    </div>;
  }
  return <Shell simple={isSimple} actions={id && (isSimple
    ? view === "settings" && <button className="secondary" onClick={() => setView("home")}>{easy.back}</button>
    : <>
    <button className="secondary" onClick={() => setView(view === "settings" ? "home" : "settings")}>{view === "settings" ? t.back : easy.settings}</button>
    <Link className="secondary" href="/account/security">{t.security.title}</Link>
    <button className="secondary" disabled={busy} onClick={logout}>{t.logout}</button>
  </>)}>{body}</Shell>;
}
