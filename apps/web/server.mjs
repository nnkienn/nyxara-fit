import { createServer } from "node:http";
import { isIP } from "node:net";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    dev: { type: "boolean" },
    hostname: { type: "string", short: "H", default: "0.0.0.0" },
    port: { type: "string", short: "p", default: process.env.PORT ?? "3000" },
    webpack: { type: "boolean" },
    turbo: { type: "boolean" },
    turbopack: { type: "boolean" },
  },
});

// nnkienn: dùng cùng dạng IPv4 cho socket IPv4 và IPv4 ánh xạ trong IPv6
function normalizeIP(ip) {
  const mapped = ip?.startsWith("::ffff:") ? ip.slice(7) : undefined;
  return mapped && isIP(mapped) === 4 ? mapped : ip;
}

// nnkienn: tạo lại header chuyển tiếp từ socket hoặc Cloudflare của ingress đã cho phép
function setForwardedHeaders(request) {
  const peer = normalizeIP(request.socket.remoteAddress);
  const trusted = trustedProxies.has(peer);
  const cloudflare = request.headers["cf-connecting-ip"];
  const forwarded = trusted && typeof cloudflare === "string" && isIP(cloudflare)
    ? normalizeIP(cloudflare) : peer;
  if (forwarded) request.headers["x-forwarded-for"] = forwarded;
  else delete request.headers["x-forwarded-for"];
  request.headers["x-forwarded-proto"] =
    trusted && request.headers["x-forwarded-proto"] === "https" ? "https" : "http";
}

const port = Number(values.port);
process.env.NODE_ENV ??= values.dev ? "development" : "production";
const { default: next } = await import("next");
const app = next({
  dev: Boolean(values.dev), hostname: values.hostname, port,
  turbopack: Boolean(values.dev && (values.turbo || values.turbopack || !values.webpack)),
});
const handle = app.getRequestHandler();
await app.prepare();
const trustedProxies = new Set((process.env.FIT_WEB_TRUSTED_PROXIES ?? "")
  .split(",").map(ip => ip.trim()).filter(Boolean).map(normalizeIP));
if ([...trustedProxies].some(ip => !isIP(ip))) {
  throw new Error("FIT_WEB_TRUSTED_PROXIES chỉ nhận địa chỉ IP của ingress.");
}

// nnkienn: chuyển request đã chuẩn hóa qua router và rewrite có sẵn của Next
function serve(request, response) {
  setForwardedHeaders(request);
  void handle(request, response).catch(() => {
    if (response.headersSent) response.destroy();
    else response.writeHead(500).end("Lỗi máy chủ.");
  });
}

createServer(serve).listen(port, values.hostname);
