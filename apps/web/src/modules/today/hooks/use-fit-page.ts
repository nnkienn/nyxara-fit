"use client";

import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";
import { useCallback,useEffect,useRef,useState } from "react";
import { apiData,FitApiError,type components } from "@nyxara-fit/shared";
import { appRegistrationKey } from "@/modules/auth/hooks/use-auth-panel";
import { cachedFamilyAccess, checkFamilyAccess, clearFamilyAccessCache } from "@/modules/account/services/family-access";
import { browserApi,errorText } from "@/client/api";
import "@/modules/journal/nutrition.css";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];

type Profile = components["schemas"]["ProfileResponse"];
type Snapshot = {
  profile: Profile;
  health: HealthStatus;
  plan: Plan | null;
  planError?: string;
};


// nnkienn: chuyển bước theo API, phân biệt lộ trình trống với lỗi tải dữ liệu
export function useFitPage({ settings = false, today = false }: { settings?: boolean; today?: boolean }) {
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [family, setFamily] = useState(() => (settings ? cachedFamilyAccess() : false));
  const [familyError, setFamilyError] = useState("");
  const [familyAttempt, setFamilyAttempt] = useState(0);
  const [edit, setEdit] = useState<"screening">();
  const [verify, setVerify] = useState(false);
  const modeDialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [error, setError] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const writing = useRef(false);
  const profile = snapshot?.profile;
  const status = snapshot?.health;
  const plan = snapshot?.plan;
  const simple = profile?.ui_mode === "simple";
  const stage = status?.stage;
  const screen = `${settings}:${simple}:${edit ?? stage}:${status?.choose_starting_goal}:${verify}:${creating}:${planReady}:${Boolean(plan)}`;

  // nnkienn: chỉ hiển thị bước mới sau khi đọc đủ dữ liệu cho bước đó
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const entry = apiData(await browserApi.GET("/auth/session"));
      if (entry.destination !== "/app") {
        router.replace(entry.destination);
        return;
      }
      // nnkienn: xác minh lại mã mở sau khi client đã xoay phiên web hết hạn
      if (today && location.hash.startsWith("#reminder=")) {
        const opened = location.hash.slice("#reminder=".length);
        history.replaceState(history.state, "", location.pathname + location.search);
        const result = await browserApi.GET("/me/notification-preferences", { params: { query: { opened } } });
        const target = result.data?.destination;
        if (target === "workout") {
          router.replace("/app/workout");
          return;
        }
        if (target === "journal_meal" || target === "journal_water") {
          router.replace(target === "journal_water" ? "/app/journal#water-entry" : "/app/journal#meal-entry");
          return;
        }
      }
      const me = apiData(await browserApi.GET("/profiles/me"));
      const params = { path: { profile_id: me.id } };
      const health = apiData(await browserApi.GET("/profiles/{profile_id}/health", { params }));
      const next: Snapshot = { profile: me, health, plan: null };
      if (!today && !settings && health.stage === "ready") {
        try {
          next.plan = apiData(await browserApi.GET("/plans/{profile_id}", { params }));
        } catch (failure) {
          if (failure instanceof FitApiError && failure.status === 401) throw failure;
          next.planError = errorText(failure, t.setup.loadError);
        }
      }
      setSnapshot(next);
      setEdit(undefined);
      setVerify(health.stage === "verify_email" && !!sessionStorage.getItem(appRegistrationKey));
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        clearFamilyAccessCache();
        setSnapshot(undefined);
        router.replace("/login");
      } else {
        setError(errorText(failure, t.error));
      }
    } finally {
      setBusy(false);
    }
  }, [router, settings, t, today]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { content.current?.querySelector("h1")?.focus(); }, [screen]);
  const settingsProfileId = settings && !simple ? profile?.id : undefined;
  useEffect(() => {
    setFamilyError("");
    if (!settingsProfileId) {
      if (simple) setFamily(false);
      return;
    }
    setFamily(cachedFamilyAccess(settingsProfileId));
    const controller = new AbortController();
    void checkFamilyAccess(settingsProfileId, controller.signal).then(allowed => {
      if (!controller.signal.aborted) setFamily(allowed);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setFamilyError(errorText(failure, t.error));
    });
    return () => controller.abort();
  }, [familyAttempt, settingsProfileId, simple, t.error]);

  // nnkienn: chỉ chuyển màn hoặc cập nhật Cài đặt khi backend đã lưu lựa chọn
  async function saveStartingGoal(goal: components["schemas"]["StartingGoalInput"]["goal"]) {
    if (!profile || busy || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = apiData(await browserApi.PUT("/profiles/{profile_id}/starting-goal", {
        params: { path: { profile_id: profile.id } },
        body: { goal },
      }));
      setSnapshot(current => current && { ...current, health: {
        ...current.health, starting_goal: saved.goal, choose_starting_goal: false,
      } });
      if (settings) router.replace("/account");
      else router.replace(saved.destination === "meal_entry" ? "/app/journal#meal-entry" : "/app/workout");
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      else setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  // nnkienn: mở màn xác nhận ngay khi API đã lưu lộ trình
  async function generate() {
    if (!profile || writing.current) return;
    writing.current = true;
    setCreating(true);
    setError("");
    const params = { path: { profile_id: profile.id } };
    try {
      const saved = apiData(await browserApi.POST("/plans/{profile_id}", { params }));
      setSnapshot(current => current && { ...current, plan: saved });
      setPlanReady(true);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      setError(errorText(failure, t.setup.createError));
    } finally {
      setCreating(false);
      writing.current = false;
    }
  }

  // nnkienn: lưu chế độ hiển thị vào cùng hồ sơ được app sử dụng
  async function changeMode() {
    if (!profile || busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = apiData(await browserApi.PATCH("/profiles/{profile_id}", {
        params: { path: { profile_id: profile.id } },
        body: { ui_mode: simple ? "standard" : "simple" },
      }));
      setSnapshot(current => current && { ...current, profile: saved });
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return {
    simple, t, easy, error, busy, modeDialog, family, stage,
    setEdit, status, familyError, setFamilyAttempt, profile, locale, load, edit, verify, setVerify,
    snapshot, creating, plan, planReady, setPlanReady, generate, setError, content,
    changeMode, saveStartingGoal,
  };
}
