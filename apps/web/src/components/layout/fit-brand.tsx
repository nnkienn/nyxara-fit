import Image from "next/image";

// nnkienn: nhận diện Fit gọn trên header web và trang giới thiệu
export function FitBrand() {
  return <>
    <Image className="fit-brand-icon" src="/icon-192.png" unoptimized width={36} height={36} alt="" />
    <span className="fit-wordmark" aria-hidden="true"><strong>Fit</strong><small>Nyxara</small></span>
  </>;
}
