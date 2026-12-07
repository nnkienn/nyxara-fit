import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const apiUrl = (process.env.FIT_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const isDev = process.env.NODE_ENV === "development";
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // nnkienn: dùng cùng URL nội bộ cho proxy và router để rewrite tiếng Việt ở cùng origin
  skipProxyUrlNormalize: true,
  images: { qualities: [75, 90] },
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // nnkienn: dùng compiler API của TypeScript 5.9 khi tiến trình CLI không trả --showConfig
    useTypeScriptCli: false,
  },
  transpilePackages: ["@nyxara-fit/shared"],
  // nnkienn: thay worker cũ ngay ở endpoint của nó khi chuyển sang dev
  async rewrites() {
    return {
      beforeFiles: isDev ? [{ source: "/sw.js", destination: "/sw-dev.js" }] : [],
      afterFiles: [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }],
      fallback: [],
    };
  },
  // nnkienn: không cache dữ liệu cá nhân qua trình duyệt hoặc proxy
  async headers() {
    return ["/api/:path*", "/sw.js"].map(source => ({
      source, headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
};
export default createNextIntlPlugin("./src/i18n/request.ts")(config);
