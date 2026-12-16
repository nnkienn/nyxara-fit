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

// nnkienn: chỉ mở đích được máy chủ xác nhận, không dùng URL từ thông báo
test("reminder click reuses a matching Fit tab and rejects stale and external destinations", async () => {
  const events = [];
  let notification;
  let destination = "workout";
  const handlers = loadWorker("sw.js", {
    registration: { showNotification: async (title, options) => { notification = { title, ...options }; } },
    clients: {
      matchAll: async () => [
        { url: "https://example.org/app/workout", focus: () => assert.fail("wrong origin") },
        { url: origin + "/en/app/workout", focus: () => events.push("focus") },
      ],
      openWindow: path => events.push(path),
    },
  }, {}, async (path, options) => {
    assert.equal(path, "/api/me/notification-preferences?opened=opaque");
    assert.equal(options.cache, "no-store");
    return destination === "expired" ? new Response(null, { status: 401 }) : Response.json({ destination });
  });
  let done;
  const event = { waitUntil: task => { done = task; } };
  handlers.get("push")({ ...event, data: { json: () => ({
    id: "opaque", title: "Fit", body: "Lời nhắc", url: "https://example.org",
  }) } });
  await done;
  assert.equal(notification.tag, "fit-workout");
  assert.equal(notification.body, "Lời nhắc");
  assert.deepEqual(Object.keys(notification.data), ["id"]);
  for (destination of ["workout", "home", "https://example.org", "expired"]) {
    handlers.get("notificationclick")({ ...event, notification: { ...notification, close() {} } });
    await done;
  }
  assert.deepEqual(events, ["focus", "/app", "/app", "/app#reminder=opaque"]);
});

// nnkienn: luôn gọi showNotification khi payload hỏng và giữ /en khi mở tab mới
test("push fallback satisfies userVisibleOnly and click preserves English locale", async () => {
  const shown = [];
  const opened = [];
  const handlers = loadWorker("sw.js", {
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } },
    clients: { matchAll: async () => [], openWindow: path => opened.push(path) },
  }, {}, async () => Response.json({ destination: "workout", options: { locale: "en" } }));
  let done;
  const event = { waitUntil: task => { done = task; } };
  handlers.get("push")({ ...event, data: { json: () => { throw new SyntaxError("bad json"); } } });
  await done;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, "Nyxara Fit");
  assert.deepEqual(Object.keys(shown[0].data), []);

  handlers.get("notificationclick")({ ...event, notification: { data: { id: "abc" }, close() {} } });
  await done;
  assert.deepEqual(opened, ["/en/app/workout"]);
});

// nnkienn: nhắc ăn uống cuối ngày dùng tag riêng và mở đúng phần bữa ăn hoặc nước uống
test("daily check-in push uses its own tag and routes to meal or water journal anchors", async () => {
  const shown = [];
  const opened = [];
  let destination = "journal_meal";
  const handlers = loadWorker("sw.js", {
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } },
    clients: { matchAll: async () => [], openWindow: path => opened.push(path) },
  }, {}, async () => Response.json({ destination, options: { locale: "vi" } }));
  let done;
  const event = { waitUntil: task => { done = task; } };
  handlers.get("push")({ ...event, data: { json: () => ({
    id: "chk-1", kind: "daily_checkin", title: "Fit hỏi thăm cuối ngày nè", body: "Uống nước nha!",
  }) } });
  await done;
  assert.equal(shown[0].tag, "fit-daily-checkin");
  assert.equal(shown[0].badge, "/icon-192.png");

  for (destination of ["journal_meal", "journal_water"]) {
    handlers.get("notificationclick")({ ...event, notification: { data: { id: "chk-1" }, close() {} } });
    await done;
  }
  assert.deepEqual(opened, ["/app/journal#meal-entry", "/app/journal#water-entry"]);
});
