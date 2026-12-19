"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useFitCopy } from "@/i18n/copy";
import { LanguageSwitch } from "./language-switch";
import { FitBrand } from "./fit-brand";
import { NavIcon } from "./nav-icon";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { MealCaptureButton } from "@/modules/journal/meal-capture";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

const ExerciseQuestions = dynamic(() => import("@/modules/exercises/pages/exercise-questions").then(module => module.ExerciseQuestions));
export { NavIcon } from "./nav-icon";

const coachEvent = "fit:open-coach";
// nnkienn: vườn nhỏ — thẻ trong trang mở hộp trò chuyện của Shell mà không cần truyền ref
export function openFitCoach() {
  window.dispatchEvent(new Event(coachEvent));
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
    <form method="dialog" className="fit-quick-close"><button className="secondary icon-button" aria-label={t.journal.cancel}><NavIcon name="close" /></button></form>
    {/* nnkienn: ưu tiên tiêu đề trong cơ chế focus của dialog, trước ô tệp ẩn */}
    <h2 id="fit-quick-title" tabIndex={-1} ref={heading => { heading?.setAttribute("autofocus", ""); }}>
      {t.dashboard.quickLog}
    </h2>
    <MealCaptureButton className="fit-quick-capture" />
    {actions.map(action => <Link key={action.href} className="fit-quick-action" data-tone={action.tone}
      href={action.href} onClick={close}><span><NavIcon name={action.icon} /></span>{action.label}</Link>)}
  </dialog>;
}

// nnkienn: header mọi tab chỉ gồm logo, tab và Cá nhân; h1 của màn nằm trong <main>
export function Shell({ children, actions, simple = false, appChrome = false, navigation, screen }: {
  children: ReactNode; actions?: ReactNode; simple?: boolean; appChrome?: boolean;
  navigation?: "today" | "workout" | "journal" | "settings";
  screen?: "today" | "workout" | "nutrition" | "rest" | "offline";
}) {
  const { t, easy } = useFitCopy();
  const coach = useRef<HTMLDialogElement>(null);
  const quick = useRef<HTMLDialogElement>(null);
  const [coachOpened, setCoachOpened] = useState(false);
  const hasNavigation = navigation && !simple;
  // nnkienn: tải trò chuyện khi người dùng mở trợ lý
  const openCoach = useCallback(() => {
    setCoachOpened(true);
    coach.current?.showModal();
  }, []);
  // nnkienn: vườn nhỏ — nghe lời mời trò chuyện từ thẻ Fit trên trang
  useEffect(() => {
    if (!hasNavigation) return;
    window.addEventListener(coachEvent, openCoach);
    return () => window.removeEventListener(coachEvent, openCoach);
  }, [hasNavigation, openCoach]);
  return (
    <div data-screen={screen} className={[simple && "simple-mode", appChrome && "app-shell", hasNavigation && "app-shell-nav"].filter(Boolean).join(" ")}>
      {appChrome && <a className="app-skip" href="#app-main">{t.dashboard.skip}</a>}
      <header className="top">
        <div className="bar">
          {simple && navigation === "workout" ? <span className="brand"><FitBrand /></span> :
          <Link href={appChrome ? "/app" : "/"} className="brand" aria-label={t.brand}>
            <FitBrand />
          </Link>}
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
            <NotificationBell />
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
            <form method="dialog"><button type="submit" className="secondary icon-button" aria-label={t.coach.closeChat}><NavIcon name="close" /></button></form>
          </header>
          {coachOpened && <ExerciseQuestions embedded
            suggestions={t.coach.quickQuestions[navigation === "workout" || navigation === "journal" ? navigation : "today"]} />}
        </dialog>
      </>}
    </div>
  );
}

// nnkienn: thông báo trạng thái có thể đọc bằng trình đọc màn hình
export function Notice({ children, status = "status" }: { children: ReactNode; status?: "status" | "alert" }) {
  return <p className={status === "alert" ? "notice alert" : "notice"} role={status}>{children}</p>;
}


// nnkienn: khung tải tĩnh để giữ chỗ và thông báo cho trình đọc màn hình
export function Loading({ lines = 2 }: { lines?: number }) {
  const { t } = useFitCopy();
  return <div className="fit-loading" role="status">
    <span className="sr-only">{t.loading}</span>
    {Array.from({ length: lines }, (_, index) => <span className="fit-skeleton" key={index} />)}
  </div>;
}
