import * as AppleAuthentication from "expo-apple-authentication";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { apiData, standard as t, type components } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { acceptLogin, clearDeletedAccount, loginHeaders } from "./auth";

export type Provider = components["schemas"]["SignInMethods"]["providers"][number];
const mobileReturn = "nyxara-fit://oauth-return";

// nnkienn: giao diện chỉ hiện công cụ đã cấu hình và được bản cài hỗ trợ
export async function availableProviders() {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return [] as Provider[];
  const options = apiData(await nativeApi.GET("/auth/oauth/options"));
  const providers: Provider[] = options.google ? ["google"] : [];
  if (Platform.OS === "ios" && options.apple_native && await AppleAuthentication.isAvailableAsync()) {
    providers.push("apple");
  }
  return providers;
}

// nnkienn: giữ verifier trong bộ nhớ và dùng trình duyệt hệ thống hoặc Apple native
export async function authorize(provider: Provider, purpose: "login" | "delete" | "withdraw") {
  const native_apple = provider === "apple";
  const headers = await loginHeaders();
  const path = purpose === "login" ? "/auth/oauth/{provider}/start"
    : purpose === "withdraw" ? "/auth/oauth/{provider}/withdraw" : "/auth/oauth/{provider}/delete";
  const flow = apiData(await nativeApi.POST(path, {
    params: { path: { provider } }, body: { native_apple }, headers,
  }));
  if (native_apple) {
    if (!flow.nonce) throw new Error(t.security.providerRetry);
    try {
      const credentials = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
        state: flow.state, nonce: flow.nonce,
      });
      if (credentials.state !== flow.state || !credentials.authorizationCode) {
        throw new Error(t.security.providerRetry);
      }
      return { state: flow.state, verifier: flow.verifier, apple_code: credentials.authorizationCode };
    } catch (failure) {
      if (typeof failure === "object" && failure && "code" in failure && failure.code === "ERR_REQUEST_CANCELED") return null;
      throw failure;
    }
  }
  if (!flow.authorization_url) throw new Error(t.security.providerRetry);
  const result = await WebBrowser.openAuthSessionAsync(flow.authorization_url, mobileReturn);
  if (result.type !== "success") return null;
  if (result.url !== mobileReturn && result.url !== mobileReturn + "/") throw new Error(t.security.providerRetry);
  return { state: flow.state, verifier: flow.verifier };
}

// nnkienn: hoàn tất đăng nhập native từ kết quả đã xác minh trên server
export async function loginProvider(provider: Provider, inviteCode?: string) {
  const proof = await authorize(provider, "login");
  if (!proof) return null;
  return acceptLogin(apiData(await nativeApi.POST("/auth/oauth/complete", {
    body: { ...proof, invite_code: inviteCode }, headers: await loginHeaders(),
  })));
}

// nnkienn: hoàn tất xóa tài khoản sau xác thực lại với nhà cung cấp đã liên kết
export async function deleteWithProvider(provider: Provider, code?: string) {
  const proof = await authorize(provider, "delete");
  if (!proof) return false;
  apiData(await nativeApi.POST("/auth/oauth/complete-delete", {
    body: { ...proof, code }, headers: await loginHeaders(),
  }));
  await clearDeletedAccount();
  return true;
}
