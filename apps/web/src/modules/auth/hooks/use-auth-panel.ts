import { useState, type FormEvent } from "react";
import { apiData, type InterfaceCopy, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";

type Credentials = components["schemas"]["Credentials"];
type LoginResult = components["schemas"]["SessionResponse"] | components["schemas"]["MfaLogin"];

// nnkienn: đăng ký, xác minh bằng mã và đăng nhập với cookie web
export function useAuthPanel({ signedIn, initialMode = "login", allowRegistration = true, t }: {
  signedIn: () => Promise<void>;
  initialMode?: "login" | "register";
  allowRegistration?: boolean;
  t: InterfaceCopy;
}) {
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState<{ id: string; credentials: Credentials }>();
  const [challenge, setChallenge] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // nnkienn: chỉ chuyển sang hồ sơ sau khi máy chủ đã cấp phiên
  async function completeLogin(result: LoginResult) {
    if ("mfa_challenge" in result) {
      setChallenge(result.mfa_challenge);
      return;
    }
    if (result.mfa_enrollment_required && allowRegistration) {
      window.location.assign("/account/security");
      return;
    }
    await signedIn();
  }

  // nnkienn: chỉ giữ thông tin đăng ký trong bộ nhớ đến khi xác minh
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (challenge) {
        const result = apiData(await browserApi.POST("/auth/login/mfa", {
          body: { challenge, code: String(fields.get("code")).trim() },
        }));
        setChallenge(undefined);
        await completeLogin(result);
        return;
      }
      if (pending) {
        apiData(await browserApi.POST("/auth/verify-email", {
          body: { registration_id: pending.id, code: String(fields.get("code")) },
        }));
        setPending(undefined);
        setMode("login");
        const result = apiData(await browserApi.POST("/auth/login", { body: pending.credentials }));
        await completeLogin(result);
        return;
      }
      const body = { email: String(fields.get("email")), password: String(fields.get("password")) };
      if (mode === "register") {
        const result = apiData(await browserApi.POST("/auth/register", { body }));
        setPending({ id: result.registration_id, credentials: body });
      } else {
        await completeLogin(apiData(await browserApi.POST("/auth/login", { body })));
      }
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: gửi mã mới qua cùng giới hạn tần suất của máy chủ
  async function resend() {
    if (!pending) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = apiData(await browserApi.POST("/auth/register", { body: pending.credentials }));
      setPending({ ...pending, id: result.registration_id });
      setNotice(t.entry.emailSent);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: đưa biểu mẫu về bước đăng nhập hoặc đăng ký và dọn dữ liệu bước trước
  function switchMode() {
    setError("");
    setNotice("");
    setPending(undefined);
    setChallenge(undefined);
    setMode(pending ? "register" : mode === "login" && !challenge ? "register" : "login");
  }

  return { mode, pending: pending?.id, challenge: !!challenge, busy, error, notice, submit, resend, switchMode };
}
