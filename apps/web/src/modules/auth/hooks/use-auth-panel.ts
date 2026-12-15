import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, FitApiError, type InterfaceCopy, type components } from "@nyxara-fit/shared";
import { captureInvite, inviteKey } from "../components/invite-capture";
import { browserApi, errorText } from "@/client/api";

type Credentials = components["schemas"]["Credentials"];
type LoginResult = components["schemas"]["SessionResponse"] | components["schemas"]["MfaLogin"];
type Pending = { id: string; email: string };
type Field = keyof Credentials | "code" | "legal";
type FieldErrors = Partial<Record<Field, string>>;
export const appRegistrationKey = "fit-registration-app";

// nnkienn: khôi phục bước nhập mã theo tab; mật khẩu chỉ sống trong bộ nhớ
export function useAuthPanel({ signedIn, initialMode, allowRegistration, standalone, t }: {
  signedIn: () => Promise<void>;
  initialMode: "login" | "register";
  allowRegistration: boolean;
  standalone: boolean;
  t: InterfaceCopy;
}) {
  const key = standalone ? "fit-registration-public" : appRegistrationKey;
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState<Pending>();
  const [email, setEmail] = useState("");
  const [challenge, setChallenge] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState("");
  const password = useRef<string>(undefined);
  const registerErrors = { email: t.entry.invalidEmail, password: t.entry.invalidPassword };

  useEffect(() => {
    captureInvite();
    if (!allowRegistration || initialMode !== "register") return;
    const id = sessionStorage.getItem(key);
    const address = sessionStorage.getItem(key + "-email");
    if (id && address) setPending({ id, email: address });
  }, [allowRegistration, initialMode, key]);

  // nnkienn: ghi email trước để mã chỉ xuất hiện khi tab đã lưu đủ hai trường
  function setRegistration(next?: Pending) {
    if (next) {
      sessionStorage.setItem(key + "-email", next.email);
      sessionStorage.setItem(key, next.id);
    } else {
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(key + "-email");
    }
    setPending(next);
  }

  // nnkienn: chỉ chuyển sang hồ sơ sau khi máy chủ đã cấp phiên
  async function completeLogin(result: LoginResult) {
    if ("mfa_challenge" in result) {
      setChallenge(result.mfa_challenge);
      return;
    }
    sessionStorage.removeItem(inviteKey);
    if (result.mfa_enrollment_required && allowRegistration) {
      window.location.assign("/account/security");
      return;
    }
    await signedIn();
  }

  // nnkienn: dùng đăng ký hiện có cho cả lần đầu và gửi lại mã
  async function register(body: Credentials) {
    const result = apiData(await browserApi.POST("/auth/register", {
      body: { ...body, invite_code: sessionStorage.getItem(inviteKey) },
    }));
    password.current = body.password;
    setRegistration({ id: result.registration_id, email: body.email });
  }

  // nnkienn: đưa lỗi trình duyệt và lỗi FastAPI về đúng trường của biểu mẫu
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = { email: String(fields.get("email") ?? "").trim(), password: String(fields.get("password") ?? "") };
    const code = String(fields.get("code") ?? "").trim();
    setError("");
    setNotice("");
    setFieldErrors({});
    if (pending || challenge) {
      if (form.querySelector<HTMLInputElement>('input[name="code"]')?.validity.valid === false) {
        setFieldErrors({ code: pending ? t.entry.invalidCode : t.security.invalidCode });
        return;
      }
    } else if (mode === "register") {
      const errors: FieldErrors = {};
      if (form.querySelector<HTMLInputElement>('input[name="email"]')?.validity.valid === false) errors.email = registerErrors.email;
      if (form.querySelector<HTMLInputElement>('input[name="password"]')?.validity.valid === false) errors.password = registerErrors.password;
      if (form.querySelector<HTMLInputElement>('input[name="legal"]')?.validity.valid === false) errors.legal = t.entry.legalAccept;
      if (Object.keys(errors).length) { setFieldErrors(errors); return; }
    }
    let checkingCode = !!(pending || challenge);
    setBusy(true);
    try {
      if (challenge) {
        const result = apiData(await browserApi.POST("/auth/login/mfa", { body: { challenge, code } }));
        checkingCode = false;
        setChallenge(undefined);
        await completeLogin(result);
      } else if (pending) {
        apiData(await browserApi.POST("/auth/verify-email", { body: { registration_id: pending.id, code } }));
        sessionStorage.removeItem(inviteKey);
        checkingCode = false;
        const remembered = password.current;
        password.current = undefined;
        setRegistration();
        setMode("login");
        setEmail(pending.email);
        setNotice(t.entry.verifiedSignIn);
        if (remembered) await completeLogin(apiData(await browserApi.POST("/auth/login", {
          body: { email: pending.email, password: remembered },
        })));
      } else if (mode === "register") {
        await register(body);
      } else {
        await completeLogin(apiData(await browserApi.POST("/auth/login", { body })));
      }
    } catch (failure) {
      if (failure instanceof FitApiError) {
        if (checkingCode && (failure.status === 400 || failure.status === 422 || (challenge && failure.status === 401))) {
          setFieldErrors({ code: pending ? t.entry.invalidCode : t.security.invalidCode });
          return;
        }
        if (!pending && mode === "register" && failure.fields.length) {
          const errors: FieldErrors = {};
          for (const field of ["email", "password"] as const) {
            if (failure.fields.includes(field)) errors[field] = registerErrors[field];
          }
          if (Object.keys(errors).length) { setFieldErrors(errors); return; }
        }
      }
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: sau khi tải lại, yêu cầu nhập lại mật khẩu để máy chủ cấp mã mới
  async function resend() {
    if (!pending) return;
    setNotice("");
    setError("");
    setFieldErrors({});
    if (!password.current) {
      setEmail(pending.email);
      setPending(undefined);
      setMode("register");
      setNotice(t.entry.resendPassword);
      return;
    }
    setBusy(true);
    try {
      await register({ email: pending.email, password: password.current });
      setNotice(t.entry.emailSent);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: dọn phiên nhập mã khi người dùng đổi email hoặc rời bước xác thực
  function switchMode() {
    setError("");
    setFieldErrors({});
    setNotice("");
    setEmail("");
    password.current = undefined;
    if (pending) setRegistration();
    setChallenge(undefined);
    setMode(pending ? "register" : mode === "login" && !challenge ? "register" : "login");
  }

  return { mode, pending, challenge: !!challenge, busy, email, error, fieldErrors, notice, submit, resend, switchMode };
}
