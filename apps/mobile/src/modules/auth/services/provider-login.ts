import * as AppleAuthentication from "expo-apple-authentication";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { apiData, standard as t, type components } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { acceptLogin, clearDeletedAccount, loginHeaders } from "./auth";

export type Provider = components["schemas"]["SignInMethods"]["providers"][number];
const mobileReturn = "nyxara-fit://oauth-return";
const pendingKey = "nyxara-fit.oauth.pending";

// nnkienn: chỉ iOS dùng AuthenticationServices native, Android dùng luồng Apple web an toàn
export function usesNativeApple(provider: Provider) {
  return Platform.OS === "ios" && provider === "apple";
}

// nnkienn: giao diện chỉ hiện các nhà cung cấp đã cấu hình và được nền tảng hiện tại hỗ trợ
export async function availableProviders() {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return [] as Provider[];
  const options = apiData(await nativeApi.GET("/auth/oauth/options"));
  const providers: Provider[] = [];
  if (Platform.OS === "ios") {
    if (options.apple_native && await AppleAuthentication.isAvailableAsync()) {
      providers.push("apple");
    }
  } else if (options.apple) {
    providers.push("apple");
  }
  if (options.google) providers.push("google");
  if (options.facebook) providers.push("facebook");
  return providers;
}

// nnkienn: giữ bằng chứng tạm trong SecureStore để không mất verifier khi Android đóng tiến trình nền
export async function authorize(provider: Provider, purpose: "login" | "delete" | "withdraw") {
  const native_apple = usesNativeApple(provider);
  const headers = await loginHeaders();
  const path = purpose === "login" ? "/auth/oauth/{provider}/start"
    : purpose === "withdraw" ? "/auth/oauth/{provider}/withdraw" : "/auth/oauth/{provider}/delete";
  const flow = apiData(await nativeApi.POST(path, {
    params: { path: { provider } }, body: { native_apple }, headers,
  }));
  if (native_apple) {
    if (!flow.nonce) throw new Error(t.security.providerRetry);
    try {
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        flow.nonce,
      );
      const credentials = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
        state: flow.state,
        nonce: hashedNonce,
      });
      if (credentials.state !== flow.state || !credentials.authorizationCode) {
        throw new Error(t.security.providerRetry);
      }
      return {
        state: flow.state,
        verifier: flow.verifier,
        apple_code: credentials.authorizationCode,
        apple_id_token: credentials.identityToken ?? undefined,
      };
    } catch (failure) {
      if (typeof failure === "object" && failure && "code" in failure && failure.code === "ERR_REQUEST_CANCELED") return null;
      throw failure;
    }
  }
  if (!flow.authorization_url) throw new Error(t.security.providerRetry);
  const proof = { state: flow.state, verifier: flow.verifier };
  await SecureStore.setItemAsync(pendingKey, JSON.stringify({ ...proof, expiresAt: Date.now() + 300_000 }));
  try {
    const result = await WebBrowser.openAuthSessionAsync(flow.authorization_url, mobileReturn);
    if (result.type !== "success") return null;
    if (result.url !== mobileReturn && result.url !== mobileReturn + "/") {
      throw new Error(t.security.providerRetry);
    }
    return proof;
  } finally {
    await SecureStore.deleteItemAsync(pendingKey).catch(() => undefined);
  }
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
