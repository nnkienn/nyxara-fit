"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Loading, NavIcon, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { SettingAction, SettingsLayout } from "@/modules/account/components/settings-layout";
import { clearFamilyAccessCache, setFamilyAccessCache } from "@/modules/account/services/family-access";
import { ActivityReport } from "@/modules/journal/components/activity-report";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import "../family.css";

type Member = components["schemas"]["ManagedProfile"];
type Plan = components["schemas"]["Plan"];

// nnkienn: lấy chữ cái đầu từ tên hiển thị thật của thành viên
function memberInitial(name: string | null | undefined, fallback: string) {
  const clean = (name || fallback).trim();
  return (clean[0] ?? "F").toLocaleUpperCase();
}

// nnkienn: tách mã 6 số thành 2 cụm 3 số dễ đọc và gõ trên thiết bị người thân
function formatPairCode(code: string) {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

// nnkienn: đọc lộ trình của thành viên bằng quyền người quản lý hiện tại
function ManagedWeekPlan({ profileId }: { profileId: string }) {
  const { t } = useFitCopy();
  const [plan, setPlan] = useState<Plan | null>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } }, signal })
      .then(apiData).then(result => { if (!signal.aborted) setPlan(result); })
      .catch((failure: unknown) => { if (!signal.aborted) setError(errorText(failure, t.setup.loadError)); });
    return () => controller.abort();
  }, [attempt, profileId, t]);

  if (error) return <>
    <Notice status="alert">{error}</Notice>
    <button type="button" className="secondary" onClick={() => setAttempt(attempt + 1)}>{t.retry}</button>
  </>;
  if (plan === undefined) return <Loading />;
  if (!plan) return <Notice>{t.plan.empty}</Notice>;
  return <WeekPlan plan={plan} profileId={profileId} onChange={setPlan} />;
}

// nnkienn: quản lý hồ sơ, mã đăng nhập và phiên thiết bị của gia đình theo đúng quyền API
export default function FamilySettings() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const [members, setMembers] = useState<Member[]>();
  const [invite, setInvite] = useState<{ profile: string; code: string; qr: string; expires: string }>();
  const [copiedCode, setCopiedCode] = useState(false);
  const [remove, setRemove] = useState<Member>();
  const [planProfile, setPlanProfile] = useState<string>();
  const [reportProfile, setReportProfile] = useState<string>();
  const [hasPassword, setHasPassword] = useState(true);
  const [requiresCode, setRequiresCode] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // nnkienn: tải phiên, phương thức xác thực và danh sách hồ sơ được quản lý
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    setForbidden(false);
    try {
      const [sessionRes, methodsRes] = await Promise.all([
        browserApi.GET("/auth/session", { signal }),
        browserApi.GET("/auth/methods", { signal }),
      ]);
      if (signal?.aborted) return;
      const entry = apiData(sessionRes);
      if (entry.destination !== "/app") {
        router.replace(entry.destination);
        return;
      }
      const methods = apiData(methodsRes);
      setHasPassword(methods.password);

      const [meRes, profilesRes] = await Promise.all([
        browserApi.GET("/profiles/me", { signal }),
        browserApi.GET("/auth/managed-profiles", { signal }),
      ]);
      if (signal?.aborted) return;
      const me = apiData(meRes);
      if (profilesRes.response.status === 403) {
        setFamilyAccessCache(me.id, false);
        setForbidden(true);
        setMembers(undefined);
        return;
      }
      const list = apiData(profilesRes);
      setFamilyAccessCache(me.id, true);
      setMembers(list);

      if (methods.password) {
        const factorRes = await browserApi.GET("/auth/2fa", { signal });
        if (!signal?.aborted) setRequiresCode(apiData(factorRes).enabled);
      } else {
        setRequiresCode(false);
      }
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) {
        clearFamilyAccessCache();
        router.replace("/login");
      } else if (failure instanceof FitApiError && failure.status === 403) {
        setForbidden(true);
        setMembers(undefined);
      } else {
        setError(errorText(failure, t.error));
      }
    }
  }, [router, t.error]);

  useEffect(() => {
    let controller = new AbortController();
    // nnkienn: cập nhật trạng thái khi quay lại sau khi người thân đã đồng ý trên máy khác
    const refresh = () => {
      controller.abort();
      controller = new AbortController();
      void load(controller.signal);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  // nnkienn: hiển thị lỗi của đúng thao tác và ngăn gửi đồng thời từ màn này
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); }
    catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        clearFamilyAccessCache();
        router.replace("/login");
      } else {
        setError(errorText(failure, t.error));
      }
    }
    finally { setBusy(false); }
  }

  // nnkienn: tạo hồ sơ ở backend và làm mới danh sách đã được cấp quyền
  function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const display_name = String(new FormData(form).get("name") ?? "").trim();
    if (!display_name) {
      nameInput.current?.focus();
      return;
    }
    void run(async () => {
      apiData(await browserApi.POST("/auth/managed-profiles", { body: { display_name } }));
      form.reset();
      await load();
      setMessage(t.settings.familyAdded);
    });
  }

  // nnkienn: QR được dựng tại trình duyệt từ mã ngẫu nhiên của backend và giữ đúng locale
  function createInvite(profile: Member) {
    void run(async () => {
      const result = apiData(await browserApi.POST("/auth/managed-profiles/{profile_id}/invite", {
        params: { path: { profile_id: profile.id } },
      }));
      const url = new URL(localizedPaths.managed[locale], window.location.origin);
      url.hash = "code=" + result.qr_token;
      const qr = await QRCode.toDataURL(url.href, { width: 200, margin: 1 });
      setCopiedCode(false);
      setInvite({ profile: profile.id, qr, code: result.code, expires: result.expires_at });
    });
  }

  async function copyInviteCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setMessage(t.settings.familyCopiedCode);
    } catch {
      setError(t.error);
    }
  }

  // nnkienn: thu hồi cả lời mời chưa dùng và các phiên của hồ sơ đã chọn
  async function revoke(profile: Member) {
    if (!await requestConfirmation(t.security.revokeManaged, t.security.revokeAll)) return;
    void run(async () => {
      apiData(await browserApi.DELETE("/auth/managed-profiles/{profile_id}/sessions", {
        params: { path: { profile_id: profile.id } },
      }));
      if (invite?.profile === profile.id) setInvite(undefined);
      setMessage(t.settings.familyRevoked);
    });
  }

  // nnkienn: xác nhận lại trước khi xóa hồ sơ cùng dữ liệu cá nhân
  async function deleteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!remove) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password"));
    const code = requiresCode ? String(fields.get("code")).trim() : undefined;
    if (!await requestConfirmation(t.security.deleteManagedConfirm, t.security.deleteManaged, true)) return;
    void run(async () => {
      apiData(await browserApi.POST("/auth/managed-profiles/{profile_id}/delete", {
        params: { path: { profile_id: remove.id } }, body: { password, code },
      }));
      if (invite?.profile === remove.id) setInvite(undefined);
      setRemove(undefined);
      await load();
      setMessage(t.settings.familyDeleted);
    });
  }

  return <Shell appChrome navigation="settings">
    <SettingsLayout section="family" title={t.security.family} description={t.settings.familyHint} family={!forbidden}>
      <div className="fit-family-page" aria-busy={busy}>
        {error && <div className="flow">
          <Notice status="alert">{error}</Notice>
          {!members && !forbidden && <button type="button" className="secondary" disabled={busy}
            onClick={() => run(() => load())}>{t.retry}</button>}
        </div>}
        {message && <Notice>{message}</Notice>}

        {forbidden ? <section className="fit-family-empty">
          <div className="fit-family-empty-head">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="qr" /></span>
            <strong>{t.security.family}</strong>
          </div>
          <p>{t.settings.familyAccessDenied}</p>
          <Link className="secondary" href="/account">{t.security.cancel}</Link>
        </section> : !members ? !error && <section className="fit-family-loading" role="status" aria-live="polite">
          <p>{t.loading}</p>
          <div className="fit-family-loading-bar" aria-hidden="true" />
          <div className="fit-family-loading-bar" data-short="" aria-hidden="true" />
        </section> : <>
          <form method="post" className="fit-family-create" onSubmit={addMember}>
            <div className="fit-family-create-head">
              <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="account" /></span>
              <div>
                <h2>{t.settings.familyCreateTitle}</h2>
                <p>{t.settings.familyHint}</p>
              </div>
            </div>
            <div className="fit-family-create-row">
              <div className="fit-family-create-field">
                <label htmlFor="fit-family-name">{t.security.managedName}</label>
                <input ref={nameInput} id="fit-family-name" name="name" maxLength={80} required disabled={busy}
                  placeholder={t.settings.familyNamePlaceholder} />
              </div>
              <button type="submit" className="button fit-family-create-submit" disabled={busy}>
                {t.security.addManaged}
              </button>
            </div>
          </form>

          {members.length === 0 ? <section className="fit-family-empty">
            <div className="fit-family-empty-head">
              <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="qr" /></span>
              <strong>{t.settings.familyEmpty}</strong>
            </div>
            <p>{t.settings.familyEmptyHelp}</p>
            <button type="button" className="secondary" onClick={() => nameInput.current?.focus()}>
              {t.security.addManaged}
            </button>
          </section> : <div className="fit-setting-group">
            <div className="fit-family-list-head">
              <h2>{t.settings.familyMembers}</h2>
              <span className="fit-family-count">
                {t.settings.familyCount.replace("{count}", String(members.length))}
              </span>
            </div>

            {members.map(profile => {
              const displayName = profile.display_name ?? t.profile;
              const pending = profile.awaiting_consent;
              return <section className="fit-family-member-card" key={profile.id} aria-labelledby={`family-member-${profile.id}`}>
                <div className="fit-family-member-head">
                  <div className="fit-family-member-id">
                    <span className="fit-family-avatar" data-pending={pending || undefined} aria-hidden="true">
                      {memberInitial(profile.display_name, t.profile)}
                    </span>
                    <h3 id={`family-member-${profile.id}`} className="fit-family-member-name">{displayName}</h3>
                  </div>
                  <span className="fit-family-status" data-pending={pending || undefined}>
                    <span className="fit-family-status-dot" aria-hidden="true" />
                    <span>{pending ? t.settings.familyStatusPending : t.settings.familyStatusReady}</span>
                  </span>
                </div>

                {pending && <Notice>{t.consent.waiting.replace("{name}", displayName)}</Notice>}

                <div className="fit-setting-list">
                  {!pending && <>
                    <div>
                      <SettingAction icon="workout" label={t.planEdit.manage} disabled={busy}
                        aria-expanded={planProfile === profile.id}
                        onClick={() => setPlanProfile(current => current === profile.id ? undefined : profile.id)} />
                      {planProfile === profile.id && <div className="fit-setting-block">
                        <ManagedWeekPlan profileId={profile.id} />
                      </div>}
                    </div>
                    <div>
                      <SettingAction icon="journal" label={t.journal.reports} disabled={busy}
                        aria-expanded={reportProfile === profile.id}
                        onClick={() => setReportProfile(current => current === profile.id ? undefined : profile.id)} />
                      {reportProfile === profile.id && <div className="fit-setting-block">
                        <ActivityReport profileId={profile.id} />
                      </div>}
                    </div>
                  </>}

                  <div>
                    <SettingAction icon="qr" label={t.security.managedInvite} disabled={busy}
                      aria-expanded={invite?.profile === profile.id}
                      onClick={() => createInvite(profile)} />
                    {invite?.profile === profile.id && <div className="fit-family-invite-box" role="status">
                      <p>{t.security.managedInviteHelp}</p>
                      <div className="fit-family-qr-frame">
                        <img src={invite.qr} alt={t.security.managedQr} width={200} height={200} />
                      </div>
                      <div className="fit-family-code-row">
                        <strong className="fit-family-code">{formatPairCode(invite.code)}</strong>
                        <button type="button" className="secondary" onClick={() => void copyInviteCode(invite.code)}>
                          {copiedCode ? t.settings.familyCopiedCode : t.settings.familyCopyCode}
                        </button>
                      </div>
                      <div className="fit-family-invite-meta">
                        <time dateTime={invite.expires}>
                          {t.settings.familyExpiresAt.replace("{time}", new Date(invite.expires).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }))}
                        </time>
                        <button type="button" className="text-button" onClick={() => setInvite(undefined)}>
                          {t.settings.familyCloseInvite}
                        </button>
                      </div>
                    </div>}
                  </div>

                  <SettingAction icon="close" label={t.security.revokeAll} disabled={busy} aria-haspopup="dialog"
                    onClick={() => revoke(profile)} />

                  <div>
                    <SettingAction icon="trash" label={t.security.deleteManaged} danger disabled={busy}
                      aria-expanded={remove?.id === profile.id}
                      onClick={() => setRemove(remove?.id === profile.id ? undefined : profile)} />
                    {remove?.id === profile.id && (hasPassword ? <form method="post" className="fit-setting-block" onSubmit={deleteMember}>
                      <label>{t.security.oldPassword}<input name="password" type="password" autoComplete="current-password" required /></label>
                      {requiresCode && <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code" minLength={6} maxLength={16} required /></label>}
                      <div className="actions">
                        <button type="submit" className="danger-button" disabled={busy}>{t.security.deleteManaged}</button>
                        <button type="button" className="secondary" onClick={() => setRemove(undefined)}>{t.security.cancel}</button>
                      </div>
                    </form> : <div className="fit-setting-block">
                      <Notice>{t.settings.familyPasswordRequired}</Notice>
                      <div className="actions">
                        <Link className="secondary" href="/forgot-password">{t.security.setPasswordThroughEmail}</Link>
                        <button type="button" className="secondary" onClick={() => setRemove(undefined)}>{t.security.cancel}</button>
                      </div>
                    </div>)}
                  </div>
                </div>
              </section>;
            })}
          </div>}
        </>}
      </div>
    </SettingsLayout>
    {confirmation}
  </Shell>;
}
