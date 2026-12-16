import Image from "next/image";
import { standard } from "@nyxara-fit/shared";
import fitMascot from "../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: nhận diện Fit thống nhất trên toàn bộ web, logo tải ngay vì luôn nằm trên màn đầu
export function FitBrand() {
  return <>
    <Image className="fit-brand-mascot" src={fitMascot} loading="eager" sizes="36px" alt="" />
    <span className="fit-app-wordmark" aria-hidden="true">{standard.brand}</span>
  </>;
}
