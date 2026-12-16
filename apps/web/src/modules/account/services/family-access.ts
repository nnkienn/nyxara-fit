import { apiData } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";

let cached: { profileId: string; allowed: boolean } | undefined;

// nnkienn: giữ trạng thái tab gia đình khi chuyển qua lại giữa các trang Cài đặt trong cùng phiên
export function cachedFamilyAccess(profileId?: string): boolean {
  if (!cached) return false;
  if (profileId && cached.profileId !== profileId) return false;
  return cached.allowed;
}

export function setFamilyAccessCache(profileId: string, allowed: boolean) {
  cached = { profileId, allowed };
}

export function clearFamilyAccessCache() {
  cached = undefined;
}

// nnkienn: kiểm tra quyền quản lý gia đình từ API duy nhất của backend
export async function checkFamilyAccess(profileId: string, signal?: AbortSignal): Promise<boolean> {
  const result = await browserApi.GET("/profiles/{profile_id}/family-access", {
    params: { path: { profile_id: profileId } },
    signal,
  });
  if (result.response.status === 403) {
    setFamilyAccessCache(profileId, false);
    return false;
  }
  apiData(result);
  setFamilyAccessCache(profileId, true);
  return true;
}
