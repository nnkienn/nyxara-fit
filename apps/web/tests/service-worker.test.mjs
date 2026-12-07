import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const origin = "http://localhost:3105";

// nnkienn: chạy đúng nội dung worker đã phát hành trong môi trường cache thử nghiệm
function loadWorker(filename, self, caches, fetch) {
  const handlers = new Map();
  runInNewContext(readFileSync(new URL(`../public/${filename}`, import.meta.url), "utf8"), {
    self: { location: { origin }, addEventListener: handlers.set.bind(handlers), ...self },
    caches, fetch, URL, Request, Response,
  });
  return handlers;
}

test("dev stylesheet responses stay fresh while immutable build assets are reused", async () => {
  const entries = new Map();
  let fetches = 0;
  const handlers = loadWorker("sw.js", {}, { open: async () => ({
    match: async request => entries.get(request.url)?.clone(),
    put: async (request, response) => entries.set(request.url, response),
  }) }, async request => new Response(`version-${++fetches}`, { headers: {
    "Cache-Control": request.url.endsWith("/build.css") ? "public, max-age=31536000, immutable" : "no-cache, must-revalidate",
  } }));

  // nnkienn: gọi cùng URL nhiều lần như khi tab dev tải lại stylesheet
  async function read(path) {
    let response;
    handlers.get("fetch")({
      request: new Request(`${origin}/_next/static/${path}`),
      respondWith: promise => { response = promise; },
    });
    return (await response).text();
  }

  assert.equal(await read("dev.css"), "version-1");
  assert.equal(await read("dev.css"), "version-2");
  assert.equal(await read("build.css"), "version-3");
  assert.equal(await read("build.css"), "version-3");
});

test("dev retires the old worker and removes only Fit caches before notifying tabs", async () => {
  const steps = [];
  const handlers = loadWorker("sw-dev.js", {
    skipWaiting: async () => steps.push("skip-waiting"),
    clients: {
      claim: async () => steps.push("claim"),
      matchAll: async () => [{ postMessage: message => steps.push(message) }],
    },
    registration: { unregister: async () => steps.push("unregister") },
  }, {
    keys: async () => ["nyxara-fit-static-v3", "nyxara-fit-static-v4", "other-cache"],
    delete: async key => steps.push(key),
  });

  assert.equal(handlers.has("fetch"), false);
  for (const event of ["install", "activate"]) {
    let completed;
    handlers.get(event)({ waitUntil: promise => { completed = promise; } });
    await completed;
  }
  assert.deepEqual(steps, [
    "skip-waiting", "nyxara-fit-static-v3", "nyxara-fit-static-v4", "claim", "unregister", "nyxara-fit-dev-worker-retired",
  ]);
});
