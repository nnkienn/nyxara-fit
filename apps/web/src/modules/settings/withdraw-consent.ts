import { apiData, type paths, type Locale } from "@nyxara-fit/shared";
import { browserSets } from "@/modules/workout/browser-sets";
import { clearLocalWorkout } from "@/modules/workout/set-queue";
import { browserApi } from "@/client/api";
import { getPathname } from "@/i18n/navigation";
import { profileWizardKey } from "@/modules/health/components/health-forms";

// nnkienn: dọn bản nháp đúng hồ sơ sau khi rút đồng ý và mở lại bước đồng ý
export async function withdrawConsent(id: string, locale: Locale, body:
  paths["/profiles/{profile_id}/withdraw-consent"]["post"]["requestBody"]["content"]["application/json"]) {
  apiData(await browserApi.POST("/profiles/{profile_id}/withdraw-consent", {
    params: { path: { profile_id: id } }, body,
  }));
  clearLocalWorkout(browserSets, id);
  for (const simple of [true, false]) for (const editing of [true, false]) {
    sessionStorage.removeItem(profileWizardKey(id, simple, editing));
  }
  window.location.replace(getPathname({ locale, href: "/app" }));
}
