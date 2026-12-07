import dynamic from "next/dynamic";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { LanguageSwitch } from "./language-switch";
import { FitBrand } from "./fit-brand";
import { useRef, useState, type ReactNode } from "react";
import { MealCaptureButton } from "@/modules/journal/meal-capture";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

const ExerciseQuestions = dynamic(() => import("@/modules/exercises/pages/exercise-questions").then(module => module.ExerciseQuestions));
const navigationPaths = {
  today: "M4 10.5 12 4l8 6.5V20H4z M9 20v-7h6v7",
  workout: "M7 6v12m10-12v12M4 9v6m16-6v6M7 12h10M2 12h2m16 0h2",
  journal: "M5 4h14v16H5z M8 4v16m3-11h5m-5 4h5",
  reports: "M4 20h16M7 16v-4m5 4V8m5 8V4",
  coach: "M20 15a3 3 0 0 0 1-2V7a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h2v4l5-4h5a3 3 0 0 0 2-1z M8 10h.01m4 0h.01m4 0h.01",
  account: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
} as const;

// nnkienn: biểu tượng đi kèm nhãn tác vụ trên thanh ứng dụng
function NavIcon({ name }: { name: keyof typeof navigationPaths }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={navigationPaths[name]} /></svg>;
}

// nnkienn: khung trang điều hướng nhẹ cho máy tính và điện thoại
export function Shell({ children, actions, simple = false, appChrome = false, navigation, title }: {
  children: ReactNode; actions?: ReactNode; simple?: boolean; appChrome?: boolean; title?: string;
  navigation?: "today" | "workout" | "journal" | "reports" | "settings";
}) {
  const { t, easy } = useFitCopy();
  const coach = useRef<HTMLDialogElement>(null);
  const [coachOpened, setCoachOpened] = useState(false);
  const hasNavigation = navigation && !simple;
  return (
    <div className={[simple && "simple-mode", appChrome && "app-shell", hasNavigation && "app-shell-nav"].filter(Boolean).join(" ")}>
      {appChrome && <a className="app-skip" href="#app-main">{t.dashboard.skip}</a>}
      <header className="top">
        <div className="bar">
          {hasNavigation && title ? <h1 className="fit-app-title" tabIndex={-1}>{title}</h1> : <Link href={appChrome ? "/app" : "/"} className="brand" aria-label={t.brand}>
            <FitBrand />
          </Link>}
          {hasNavigation && <nav className="fit-app-nav" aria-label={t.entry.navigation}>
            <Link href="/app" aria-current={navigation === "today" ? "page" : undefined}><NavIcon name="today" />{t.dashboard.today}</Link>
            <Link href="/app/workout" aria-current={navigation === "workout" ? "page" : undefined}><NavIcon name="workout" />{t.dashboard.training}</Link>
            <MealCaptureButton className="fit-nav-capture" />
            <Link href="/app/journal" aria-current={navigation === "journal" ? "page" : undefined}><NavIcon name="journal" />{t.journal.title}</Link>
            <Link href="/app/reports" aria-current={navigation === "reports" ? "page" : undefined}><NavIcon name="reports" />{t.journal.reports}</Link>
          </nav>}
          {hasNavigation && <div className="fit-app-tools">
            <button type="button" className="secondary icon-button" aria-haspopup="dialog" aria-label={t.coach.shortcut} onClick={() => {
              setCoachOpened(true);
              coach.current?.showModal();
            }}><NavIcon name="coach" /></button>
            <Link className="secondary icon-button fit-app-settings" href="/account" aria-label={easy.settings} aria-current={navigation === "settings" ? "page" : undefined}>
              <NavIcon name="account" />
            </Link>
          </div>}
          {(actions || (appChrome && !simple && !hasNavigation)) && <div className="actions">
            {actions}{appChrome && !simple && !hasNavigation && <LanguageSwitch />}
          </div>}
        </div>
      </header>
      <div className="fit-app-body">
        <main className="content" id={appChrome ? "app-main" : undefined} tabIndex={appChrome ? -1 : undefined}>{children}</main>
        <footer className="footer">{t.medicalNote}</footer>
      </div>
      {hasNavigation && <>
        <dialog ref={coach} className="fit-coach-dialog" aria-labelledby="fit-coach-dialog-title">
          <header className="fit-coach-dialog-header">
            <Image src={fitMascot} alt="" sizes="47px" />
            <h2 id="fit-coach-dialog-title">{t.coach.name}</h2>
            <form method="dialog"><button type="submit" className="secondary icon-button" aria-label={t.coach.closeChat}>×</button></form>
          </header>
          <div className="fit-coach-dialog-body">
            <p className="fit-coach-welcome">{t.coach.askHint}</p>
            {coachOpened && <ExerciseQuestions embedded />}
          </div>
        </dialog>
      </>}
    </div>
  );
}

// nnkienn: thông báo trạng thái có thể đọc bằng trình đọc màn hình
export function Notice({ children, status = "status" }: { children: ReactNode; status?: "status" | "alert" }) {
  return <p className={status === "alert" ? "notice alert" : "notice"} role={status}>{children}</p>;
}
