"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice, Shell } from "@/components/layout/shell";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { SettingAction, SettingsLayout } from "@/modules/account/components/settings-layout";
import { ActivityReport } from "@/modules/journal/components/activity-report";

type Member = components["schemas"]["ManagedProfile"];
type Plan = components["schemas"]["Plan"];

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
    <button className="secondary" onClick={() => setAttempt(attempt + 1)}>{t.retry}</button>
  </>;
  if (plan === undefined) return <Loading />;
  if (!plan) return <Notice>{t.plan.empty}</Notice>;
  return <WeekPlan plan={plan} profileId={profileId} onChange={setPlan} />;
}

// nnkienn: quản lý hồ sơ, mã đăng nhập và phiên thiết bị của gia đình
export default function FamilySettings() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const [members, setMembers] = useState<Member[]>();
  const [invite, setInvite] = useState<{ profile: string; code: string; qr: string; expires: string }>();
  const [remove, setRemove] = useState<Member>();
  const [planProfile, setPlanProfile] = useState<string>();
  const [reportProfile, setReportProfile] = useState<string>();
  const [requiresCode, setRequiresCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: tải hồ sơ trong hộ và điều kiện xác thực lại từ API
  async function load() {
    const [profiles, factor] = await Promise.all([
      browserApi.GET("/auth/managed-profiles"), browserApi.GET("/auth/2fa"),
    ]);
    const members = apiData(profiles);
    setRequiresCode(apiData(factor).enabled);
    setMembers(members);
  }

  useEffect(() => {
    // nnkienn: cập nhật trạng thái khi quay lại sau khi người thân đã đồng ý trên máy khác
    const refresh = () => { void load().catch((failure: unknown) => setError(errorText(failure, t.error))); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [t.error]);

  // nnkienn: hiển thị lỗi của đúng thao tác và ngăn gửi đồng thời từ màn này
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(errorText(failure, t.error)); }
    finally { setBusy(false); }
  }

  // nnkienn: tạo hồ sơ ở backend và làm mới danh sách đã được cấp quyền
  function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const display_name = String(new FormData(form).get("name")).trim();
    void run(async () => {
      apiData(await browserApi.POST("/auth/managed-profiles", { body: { display_name } }));
      form.reset();
      await load();
    });
  }

  // nnkienn: QR được dựng tại trình duyệt từ mã ngẫu nhiên của backend
  function createInvite(profile: Member) {
    void run(async () => {
      const result = apiData(await browserApi.POST("/auth/managed-profiles/{profile_id}/invite", {
        params: { path: { profile_id: profile.id } },
      }));
      const url = new URL("/managed-login", window.location.origin);
      url.hash = "code=" + result.qr_token;
      const qr = await QRCode.toDataURL(url.href, { width: 200 });
      setInvite({ profile: profile.id, qr, code: result.code, expires: result.expires_at });
    });
  }

  // nnkienn: thu hồi cả lời mời chưa dùng và các phiên của hồ sơ đã chọn
  async function revoke(profile: Member) {
    if (!await requestConfirmation(t.security.revokeManaged, t.security.revokeAll)) return;
    void run(async () => {
      apiData(await browserApi.DELETE("/auth/managed-profiles/{profile_id}/sessions", {
        params: { path: { profile_id: profile.id } },
      }));
      if (invite?.profile === profile.id) setInvite(undefined);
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
    });
  }

  return <Shell appChrome navigation={members ? "settings" : undefined}>
    <SettingsLayout section="family" title={t.security.family} description={t.settings.familyHint} family={!!members}>
    {error && <Notice status="alert">{error}</Notice>}
    {!members && (error ? <button className="secondary" disabled={busy} onClick={() => run(load)}>{t.retry}</button> : <Loading />)}
    {members && <>
      <form method="post" className="fit-setting-card fit-family-add" onSubmit={addMember}>
        <label>{t.security.managedName}<input name="name" maxLength={80} required /></label>
        <button className="button" disabled={busy}>{t.security.addManaged}</button>
      </form>
      {members.length === 0 && <p className="fit-setting-card muted">{t.settings.familyEmpty}</p>}
      {members.map(profile => <section className="fit-setting-group fit-family-member" key={profile.id}>
        <h2>{profile.display_name ?? t.profile}</h2>
        {profile.awaiting_consent && <Notice>{t.consent.waiting.replace("{name}", profile.display_name ?? t.profile)}</Notice>}
        <div className="fit-setting-list">
          {!profile.awaiting_consent && <>
            <div>
              <SettingAction icon="workout" label={t.planEdit.manage} disabled={busy} aria-expanded={planProfile === profile.id}
                onClick={() => setPlanProfile(current => current === profile.id ? undefined : profile.id)} />
              {planProfile === profile.id && <div className="fit-setting-block"><ManagedWeekPlan profileId={profile.id} /></div>}
            </div>
            <div>
              <SettingAction icon="journal" label={t.journal.reports} disabled={busy} aria-expanded={reportProfile === profile.id}
                onClick={() => setReportProfile(current => current === profile.id ? undefined : profile.id)} />
              {reportProfile === profile.id && <div className="fit-setting-block"><ActivityReport profileId={profile.id} /></div>}
            </div>
          </>}
          <div>
            <SettingAction icon="qr" label={t.security.managedInvite} disabled={busy} onClick={() => createInvite(profile)} />
            {invite?.profile === profile.id && <div className="fit-setting-block fit-family-invite" role="status">
              <p>{t.security.managedInviteHelp}</p>
              <img src={invite.qr} alt={t.security.managedQr} width={200} height={200} />
              <strong className="fit-number">{invite.code}</strong>
              <time dateTime={invite.expires}>{new Date(invite.expires).toLocaleTimeString(locale)}</time>
            </div>}
          </div>
          <SettingAction icon="close" label={t.security.revokeAll} disabled={busy} aria-haspopup="dialog" onClick={() => revoke(profile)} />
          <div>
            <SettingAction icon="trash" label={t.security.deleteManaged} danger disabled={busy} aria-expanded={remove?.id === profile.id}
              onClick={() => setRemove(remove?.id === profile.id ? undefined : profile)} />
            {remove?.id === profile.id && <form method="post" className="fit-setting-block" onSubmit={deleteMember}>
              <label>{t.security.oldPassword}<input name="password" type="password" autoComplete="current-password" required /></label>
              {requiresCode && <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code" minLength={6} maxLength={16} required /></label>}
              <div className="actions">
                <button className="danger-button" disabled={busy}>{t.security.deleteManaged}</button>
                <button className="secondary" type="button" onClick={() => setRemove(undefined)}>{t.security.cancel}</button>
              </div>
            </form>}
          </div>
        </div>
      </section>)}
    </>}
    </SettingsLayout>
    {confirmation}
  </Shell>;
}
