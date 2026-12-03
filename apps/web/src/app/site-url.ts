// nnkienn: dùng cùng URL công khai với link xác thực của API
export function publicSiteUrl(): URL | undefined {
  const value = process.env.AUTH_PUBLIC_WEB_URL;
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.pathname === "/" && !url.search && !url.hash
      && !url.username && !url.password && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return url;
  } catch {
    return;
  }
}
