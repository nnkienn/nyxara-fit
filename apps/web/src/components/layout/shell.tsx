import dynamic from "next/dynamic";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { LanguageSwitch } from "./language-switch";
import { FitBrand } from "./fit-brand";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { MealCaptureButton } from "@/modules/journal/meal-capture";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

const ExerciseQuestions = dynamic(() => import("@/modules/exercises/pages/exercise-questions").then(module => module.ExerciseQuestions));
const navigationPaths = {
  today: "M4 10.5 12 4l8 6.5V20H4z M9 20v-7h6v7",
  workout: "M7 6v12m10-12v12M4 9v6m16-6v6M7 12h10M2 12h2m16 0h2",
  journal: "M5 4h14v16H5z M8 4v16m3-11h5m-5 4h5",
  plus: "M12 5v14M5 12h14",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  meal: "M4 20h4L19 9l-4-4L4 16z",
  water: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  weight: "M4 4h16v16H4z M9 9l3 3 3-3",
  play: "M7 4v16l13-8z",
  back: "m14 5-7 7 7 7",
  history: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v5m8-5v5",
  plate: "M3 3v6a3 3 0 0 0 6 0V3M6 3v18M16 14h4V3c-3 2-4 6-4 11zm4 0v7",
  coach: "M14 5H7a4 4 0 0 0-4 4v4a4 4 0 0 0 4 4h1v4l5-4h3a4 4 0 0 0 4-4v-2M19 2v6m-3-3h6M8 10h5m-5 3h3",
  account: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
} as const;

// nnkienn: biểu tượng đi kèm nhãn tác vụ trên thanh ứng dụng
export function NavIcon({ name }: { name: keyof typeof navigationPaths }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={navigationPaths[name]} /></svg>;
}

// nnkienn: bảng ghi nhanh mở từ nút + giữa thanh tab, mỗi việc một màu theo loại dữ liệu
function QuickLog({ sheet }: { sheet: RefObject<HTMLDialogElement | null> }) {
  const { t } = useFitCopy();
  const close = () => sheet.current?.close();
  const actions = [
    { href: "/app/journal#meal-entry", icon: "meal", tone: "carbs", label: t.journal.logMeal },
    { href: "/app/journal#water-entry", icon: "water", tone: "water", label: t.dashboard.waterAdd },
    { href: "/app/journal#weight-entry", icon: "weight", tone: "fat", label: t.dashboard.logWeight },
    { href: "/app/workout", icon: "play", tone: "primary", label: t.workout.open },
  ] as const;
  return <dialog ref={sheet} className="fit-quick-sheet" aria-labelledby="fit-quick-title"
    onClick={event => { if (event.target === event.currentTarget) close(); }} onChange={close}>
    <div className="fit-quick-handle" aria-hidden="true" />
    <h2 id="fit-quick-title">{t.dashboard.quickLog}</h2>
    <MealCaptureButton className="fit-quick-capture" />
    {actions.map(action => <Link key={action.href} className="fit-quick-action" data-tone={action.tone}
      href={action.href} onClick={close}><span><NavIcon name={action.icon} /></span>{action.label}</Link>)}
  </dialog>;
}

// nnkienn: header mọi tab chỉ gồm logo, tab và Cá nhân; h1 của màn nằm trong <main>
export function Shell({ children, actions, simple = false, appChrome = false, navigation, brand = false, screen }: {
  children: ReactNode; actions?: ReactNode; simple?: boolean; appChrome?: boolean; brand?: boolean;
  navigation?: "today" | "workout" | "journal" | "settings";
  screen?: "workout" | "nutrition";
}) {
  const { t, easy } = useFitCopy();
  const coach = useRef<HTMLDialogElement>(null);
  const quick = useRef<HTMLDialogElement>(null);
  const [coachOpened, setCoachOpened] = useState(false);
  const hasNavigation = navigation && !simple;
  const openCoach = () => {
    setCoachOpened(true);
    coach.current?.showModal();
  };
  return (
    <div data-screen={screen} className={[simple && "simple-mode", appChrome && "app-shell", hasNavigation && "app-shell-nav", hasNavigation && brand && "app-shell-brand"].filter(Boolean).join(" ")}>
      {appChrome && <a className="app-skip" href="#app-main">{t.dashboard.skip}</a>}
      <header className="top">
        <div className="bar">
          <Link href={appChrome ? "/app" : "/"} className="brand" aria-label={t.brand}>
            <FitBrand />
          </Link>
          {hasNavigation && <nav className="fit-app-nav" aria-label={t.entry.navigation}>
            <Link href="/app" aria-current={navigation === "today" ? "page" : undefined}><NavIcon name="today" />{t.dashboard.today}</Link>
            <Link href="/app/workout" aria-current={navigation === "workout" ? "page" : undefined}><NavIcon name="workout" />{t.dashboard.training}</Link>
            <button type="button" className="fit-nav-plus" aria-haspopup="dialog" aria-label={t.dashboard.quickLogOpen}
              onClick={() => quick.current?.showModal()}><span><NavIcon name="plus" /></span><span className="fit-nav-plus-label">{t.dashboard.quickLog}</span></button>
            <Link href="/app/journal" aria-current={navigation === "journal" ? "page" : undefined}><NavIcon name="journal" />{t.journal.title}</Link>
            <button type="button" className="fit-nav-coach" aria-haspopup="dialog" aria-label={t.coach.shortcut} onClick={openCoach}>
              <NavIcon name="coach" />{t.coach.tab}</button>
          </nav>}
          {hasNavigation && <div className="fit-app-tools">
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
        <QuickLog sheet={quick} />
        {/* nnkienn: máy tính mở trợ lý bằng linh vật nổi góc phải, điện thoại dùng tab AI ở thanh đáy */}
        <button type="button" className="fit-coach-fab" aria-haspopup="dialog" aria-label={t.coach.shortcut} onClick={openCoach}>
          <Image src={fitMascot} alt="" sizes="64px" />
        </button>
        <dialog ref={coach} className="fit-coach-dialog" aria-labelledby="fit-coach-dialog-title">
          <header className="fit-coach-dialog-header">
            <Image src={fitMascot} alt="" sizes="44px" />
            <div><h2 id="fit-coach-dialog-title">{t.coach.name}</h2><p>{t.coach.subtitle}</p></div>
            <form method="dialog"><button type="submit" className="secondary icon-button" aria-label={t.coach.closeChat}>×</button></form>
          </header>
          {coachOpened && <ExerciseQuestions embedded />}
        </dialog>
      </>}
    </div>
  );
}

// nnkienn: thông báo trạng thái có thể đọc bằng trình đọc màn hình
export function Notice({ children, status = "status" }: { children: ReactNode; status?: "status" | "alert" }) {
  return <p className={status === "alert" ? "notice alert" : "notice"} role={status}>{children}</p>;
}
