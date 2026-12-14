"use client";

import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";
import { useCallback,useEffect,useRef,useState } from "react";
import { apiData,FitApiError,type components } from "@nyxara-fit/shared";
import { appRegistrationKey } from "@/modules/auth/hooks/use-auth-panel";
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
  const [family, setFamily] = useState(false);
  const [familyError, setFamilyError] = useState("");
  const [familyAttempt, setFamilyAttempt] = useState(0);
  const [dataPage, setDataPage] = useState<"data" | "withdraw" | "memory" | "goal">();
  const [edit, setEdit] = useState<"profile" | "screening">();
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
  const screen = `${settings}:${simple}:${dataPage}:${edit ?? stage}:${status?.choose_starting_goal}:${verify}:${creating}:${planReady}:${Boolean(plan)}`;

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
      const editingProfile = health.stage === "ready" &&
        new URLSearchParams(window.location.search).get("edit") === "profile";
      setEdit(editingProfile ? "profile" : undefined);
      setVerify(health.stage === "verify_email" && !!sessionStorage.getItem(appRegistrationKey));
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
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
    setFamily(false);
    setFamilyError("");
    if (!settingsProfileId) return;
    const controller = new AbortController();
    void browserApi.GET("/profiles/{profile_id}/family-access", {
      params: { path: { profile_id: settingsProfileId } }, signal: controller.signal,
    }).then(result => {
      if (controller.signal.aborted || result.response.status === 403) return;
      apiData(result);
      setFamily(true);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setFamilyError(errorText(failure, t.error));
    });
    return () => controller.abort();
  }, [familyAttempt, settingsProfileId, t.error]);

  // nnkienn: giữ lối vào biểu mẫu chỉnh hồ sơ khi tải lại, xóa khi lưu hoặc hủy
  function setProfileEdit(open: boolean) {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("edit", "profile");
    else url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
    setEdit(open ? "profile" : undefined);
  }

  // nnkienn: về màn trước chỉ sau khi biểu mẫu đã lưu thành công
  async function profileSaved() {
    if (edit === "profile") setProfileEdit(false);
    await load();
  }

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
      if (settings) setDataPage(undefined);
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
    simple, dataPage, t, easy, error, busy, modeDialog, setDataPage, family, stage, setProfileEdit,
    setEdit, status, familyError, setFamilyAttempt, profile, locale, settings, load, edit, verify, setVerify,
    profileSaved, snapshot, creating, plan, planReady, setPlanReady, generate, setSnapshot, setError, content,
    changeMode, saveStartingGoal,
  };
}
