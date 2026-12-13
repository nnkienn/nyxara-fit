import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";

export type Provider = components["schemas"]["SignInMethods"]["providers"][number];
export type OAuthPurpose = "login" | "link" | "delete" | "withdraw";
export type OAuthProof = { state: string; verifier: string; purpose: OAuthPurpose; profileId?: string; next: "/app" | "/delete-account" };
const oauthKey = "nyxara-fit.oauth";

// nnkienn: lưu bằng chứng OAuth theo từng tab trước khi chuyển đến nhà cung cấp
export async function startOAuth(provider: Provider, purpose: OAuthPurpose, next: OAuthProof["next"], profileId?: string) {
  const path = purpose === "login" ? "/auth/oauth/{provider}/start"
    : purpose === "withdraw" ? "/auth/oauth/{provider}/withdraw"
    : purpose === "link" ? "/auth/oauth/{provider}/link" : "/auth/oauth/{provider}/delete";
  const result = apiData(await browserApi.POST(path, { params: { path: { provider } }, body: {} }));
  if (!result.authorization_url) throw new Error("Missing OAuth authorization URL");
  const proof: OAuthProof = { state: result.state, verifier: result.verifier, purpose, next, profileId };
  sessionStorage.setItem(oauthKey, JSON.stringify(proof));
  return result.authorization_url;
}

// nnkienn: lấy rồi xóa bằng chứng khỏi tab khi quay về
export function takeOAuthProof(): OAuthProof {
  const raw = sessionStorage.getItem(oauthKey);
  sessionStorage.removeItem(oauthKey);
  if (!raw) throw new Error("Missing OAuth proof");
  return JSON.parse(raw) as OAuthProof;
}
