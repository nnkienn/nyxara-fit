import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import "../journal-switch.css";

// nnkienn: chuyển giữa nhật ký và báo cáo trong cùng tab
export function JournalSwitch({ current }: { current: "journal" | "reports" }) {
  const { t: { journal } } = useFitCopy();
  return <nav className="fit-journal-switch" aria-label={journal.tabShort}>
    <Link className="segment-button" href="/app/journal" aria-current={current === "journal" ? "page" : undefined}>{journal.tabShort}</Link>
    <Link className="segment-button" href="/app/reports" aria-current={current === "reports" ? "page" : undefined}>{journal.reports}</Link>
  </nav>;
}
