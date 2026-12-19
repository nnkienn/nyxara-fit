"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { NavIcon } from "@/components/layout/nav-icon";
import { useFitCopy } from "@/i18n/copy";
import { usePathname, useRouter } from "@/i18n/navigation";

const MealCapture = createContext<{ photo?: File; setPhoto: (photo?: File) => void } | undefined>(undefined);

// nnkienn: giữ ảnh vừa chọn trong bộ nhớ khi chuyển sang màn nhật ký
export function MealCaptureProvider({ children }: { children: ReactNode }) {
  const [photo, setPhoto] = useState<File>();
  return <MealCapture.Provider value={{ photo, setPhoto }}>{children}</MealCapture.Provider>;
}

// nnkienn: dùng cùng ảnh được chọn cho thanh điều hướng và luồng nhận dạng món
export function useMealCapture() {
  const capture = useContext(MealCapture);
  if (!capture) throw new Error("MealCaptureProvider is missing");
  return capture;
}

// nnkienn: mở trình chọn ảnh trực tiếp ở thẻ dinh dưỡng và trên thanh mobile
export function MealCaptureButton({ className }: { className: string }) {
  const { t } = useFitCopy();
  const router = useRouter();
  const pathname = usePathname();
  const { setPhoto } = useMealCapture();
  const id = useId();
  return <div className={className}>
    <input id={id} className="fit-meal-photo-input" type="file" accept="image/*" capture="environment"
      aria-describedby={id + "-hint"} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        setPhoto(file);
        if (pathname !== "/app/journal") router.push("/app/journal#meal-entry");
      }} />
    <label className="secondary fit-meal-photo-label" htmlFor={id}>
      <span><NavIcon name="camera" /></span>{t.journal.captureMeal}
    </label>
    <span id={id + "-hint"} className="sr-only">{t.journal.mealPhotoHint}</span>
  </div>;
}

// nnkienn: chuẩn hóa ảnh trong bộ nhớ trước khi gửi từ cả hai chế độ
export async function mealPhotoCanvas(file: File | HTMLVideoElement) {
  if (file instanceof File && file.size > 20 * 1024 * 1024) throw new Error("photo-size");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("photo-canvas");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return context;
  } finally {
    bitmap.close();
  }
}

// nnkienn: chỉ nén WebP khi gửi ảnh, trình quét mã dùng điểm ảnh gốc
export async function compressMealPhoto(file: File | HTMLVideoElement) {
  const { canvas } = await mealPhotoCanvas(file);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob && blob.size <= 1_000_000) resolve(blob);
    else reject(new Error("photo-size"));
  }, "image/webp", 0.8));
}
