import Image from "next/image";
import { standard } from "@nyxara-fit/shared";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: nhận diện Fit gọn trên header web, logo tải ngay vì luôn nằm trên màn đầu
export function FitBrand({ app = false }: { app?: boolean }) {
  if (app) return <>
    <Image className="fit-brand-mascot" src={fitMascot} loading="eager" sizes="32px" alt="" />
    <span className="fit-app-wordmark" aria-hidden="true">{standard.brand}</span>
  </>;
  return <>
    <Image className="fit-brand-icon" src="/icon-192.png" unoptimized loading="eager" width={36} height={36} alt="" />
    <span className="fit-wordmark" aria-hidden="true"><strong>Fit</strong><small>Nyxara</small></span>
  </>;
}
