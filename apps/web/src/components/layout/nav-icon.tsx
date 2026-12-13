import { fitIcons, type FitIconName } from "@nyxara-fit/shared";

// nnkienn: biểu tượng hai lớp (mảng màu nhạt + nét bo tròn) từ bộ dùng chung với app
export function NavIcon({ name }: { name: FitIconName }) {
  const icon: { fill?: string; line: string } = fitIcons[name];
  return <svg className="fit-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {icon.fill && <path className="fit-icon-fill" d={icon.fill} fill="currentColor" stroke="none" />}
    <path d={icon.line} />
  </svg>;
}
