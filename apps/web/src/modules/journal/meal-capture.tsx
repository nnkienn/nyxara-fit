"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { useFitCopy } from "@/i18n/copy";
import { usePathname, useRouter } from "@/i18n/navigation";

const MealCapture = createContext<{ photo?: File; setPhoto: (photo?: File) => void } | undefined>(undefined);

// nnkienn: giữ ảnh vừa chọn trong bộ nhớ khi chuyển sang nhật ký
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
      <span><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7h4l2-3h6l2 3h4v13H3z" /><circle cx="12" cy="13" r="3" />
      </svg></span>{t.journal.captureMeal}
    </label>
    <span id={id + "-hint"} className="sr-only">{t.journal.mealPhotoHint}</span>
  </div>;
}
