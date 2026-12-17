// public/sw.js — Tahleem Academy Service Worker v10
// v10 fixes:
//   1. JS chunks are NO LONGER cached by the SW — Vite hashes guarantee freshness
//      via CDN/Vercel headers. Caching chunks caused stale deploys to serve old
//      broken bundles (page-transcript-mgmt etc) even after a new deploy.
//   2. "Response body is already used" fix — navigate handler now always clones
//      the response before caching, and returns the original.
//   3. Cache name bumped to tahleem-v10 — forces old v9 cache (with stale chunks)
//      to be deleted on activate.

const CACHE_NAME = "tahleem-v14";
const ASSET_CACHE = "tahleem-assets-v1"; // hashed JS/CSS, for offline use
const ICON       = "/icons/icon-192x192.png";
const BADGE      = "/icons/icon-96x96.png";
const NOTIFICATION_IMAGE = "/icons/icon-512x512.png";

// ⚠️  HARDCODED — do NOT change to self.location.origin.
const APP_URL = "https://tahleemacademy.vercel.app";

// Strips any non-production host from an absolute URL, or prepends APP_URL to a
// relative path. Also strips dedup query params (class=...&t=...) added by scheduler.
function sanitiseUrl(raw) {
  if (!raw) return APP_URL;
  let url = raw;
  try {
    const u = new URL(raw.startsWith("http") ? raw : APP_URL + raw);
    u.searchParams.delete("class");
    u.searchParams.delete("t");
    url = u.toString();
  } catch { /* fall through */ }

  if (url.startsWith(APP_URL)) return url;
  if (url.startsWith("/")) return APP_URL + url;
  try {
    const { pathname, search, hash } = new URL(url);
    return APP_URL + pathname + search + hash;
  } catch {
    return APP_URL;
  }
}

// Extract just the path+search+hash from a full URL (for in-app navigation)
function toRelativePath(fullUrl) {
  try {
    const u = new URL(fullUrl);
    return u.pathname + u.search + u.hash || "/";
  } catch {
    return "/";
  }
}

// ── Lifecycle ─────────────────────────────────────────────────────────────────

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      cache.addAll(["/", "/manifest.json", ICON, BADGE, NOTIFICATION_IMAGE]).catch(() => {})
    )
    // No self.skipWaiting() on purpose — avoids forced reload during live class/exam.
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys =>
      // Only delete OLD app-shell caches (tahleem-v9, tahleem-v10 …). Never touch the other caches that live on
      // this origin: "transformers-cache" (the ~100 MB Quran checker model — wiping it forced a re-download after
      // every deploy), "tahleem-pdf-offline-v1" and "mushaf-svg-v1".
      Promise.all(keys.filter(k => /^tahleem-v\d+$/.test(k) && k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ── Push handler ──────────────────────────────────────────────────────────────

self.addEventListener("push", e => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: "Tahleem Academy", body: e.data ? e.data.text() : "" };
  }

  const isRing = data.type === "ring" || data.type === "class_ring";
  const title  = data.title   ?? "Tahleem Academy 🕌";
  const body   = data.body    ?? data.message ?? "";

  const url = sanitiseUrl(data.url ?? data.join_url ?? "/");
  const tag  = data.tag ?? (isRing ? "tahleem-ring" : "tahleem-push");

  const options = {
    body,
    icon:    ICON,
    badge:   BADGE,
    // Android may monochrome the compact status-bar glyph; image keeps the
    // full-colour academy mark visible in notification shade previews.
    image:   NOTIFICATION_IMAGE,
    tag,
    renotify: true,
    requireInteraction: isRing || !!data.requireInteraction,
    silent: false,
    vibrate: isRing
      ? [800, 300, 800, 300, 800, 600, 800, 300, 800]
      : (data.vibrate ?? [200, 100, 200]),
    timestamp: Date.now(),
    data: { url, type: data.type },
    actions: isRing
      ? [
          { action: "join",    title: "📹 Join Now" },
          { action: "dismiss", title: "✕ Dismiss"  },
        ]
      : [
          { action: "open",    title: "Open" },
          { action: "dismiss", title: "Dismiss" },
        ],
  };

  e.waitUntil(self.registration.showNotification(title, options));
});

// ── Notification click ────────────────────────────────────────────────────────

self.addEventListener("notificationclick", e => {
  e.notification.close();
  if (e.action === "dismiss") return;

  const fullUrl      = sanitiseUrl(e.notification.data?.url ?? "/");
  const relativePath = toRelativePath(fullUrl);

  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (client.url.startsWith(APP_URL) && "focus" in client) {
          client.postMessage({ type: "NOTIFICATION_CLICK", url: relativePath, fullUrl });
          return client.focus();
        }
      }
      return clients.openWindow(fullUrl);
    })
  );
});

// ── Push subscription change ──────────────────────────────────────────────────

self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        client.postMessage({ type: "RESUBSCRIBE_REQUIRED" });
      }
    })
  );
});

// ── Messages from app ─────────────────────────────────────────────────────────

self.addEventListener("message", e => {
  if (e.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (e.data?.type === "LIVE_CLASS_KEEPALIVE") {
    e.source?.postMessage({ type: "LIVE_CLASS_KEEPALIVE_ACK" });
    return;
  }
});

// ── Fetch — strategic caching (NO JS chunks) ──────────────────────────────────
//
// KEY DECISION: Vite JS chunks have content-hashed filenames (e.g. index-ABC123.js).
// Vercel serves them with long Cache-Control max-age. The browser's HTTP cache
// handles JS chunk freshness perfectly — the SW must NOT interfere, or stale
// chunks from old deploys get stuck in the SW cache and cause crashes even after
// a new deploy.
//
// What the SW DOES cache:
//   - The app shell (/) for offline support
//   - Static assets: images, fonts, icons (change rarely, safe to cache)
//
// What the SW does NOT cache:
//   - .js files (Vite chunks) — browser HTTP cache handles these
//   - .css files — also chunk-hashed by Vite, let browser handle
//   - API calls, Supabase, LiveKit, external fonts

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (!e.request.url.startsWith(self.location.origin)) return;

  // Never intercept external services
  if (
    e.request.url.includes("supabase.co") ||
    e.request.url.includes("livekit") ||
    e.request.url.includes("anthropic.com") ||
    e.request.url.includes("fonts.googleapis.com") ||
    e.request.url.includes("fonts.gstatic.com")
  ) return;

  // Never intercept JS or CSS — Vite hashes + Vercel CDN handle these correctly.
  // SW caching JS chunks causes stale bundles to persist across deploys.
  // Vite JS/CSS have content-hashed names, so a saved copy is never out of date.
  // Only real JS/CSS is saved: a missing chunk is rewritten to index.html.
  if (/\/assets\/.*\.(js|css)(\?.*)?$/.test(e.request.url)) {
    e.respondWith(
      caches.open(ASSET_CACHE).then(async cache => {
        const cached = await cache.match(e.request, { ignoreVary: true });
        if (cached) return cached;
        const response = await fetch(e.request);
        const type = response.headers.get("content-type") || "";
        if (response.ok && /javascript|css/.test(type)) {
          cache.put(e.request, response.clone()).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // Navigation requests: network-first. index.html is served with
  // Cache-Control: no-store precisely so every navigation gets the current
  // deployment's asset hashes — a stale cached shell here means the browser
  // tries to load JS chunks from a previous deploy that no longer exist,
  // which throws ChunkLoadError and (via ErrorBoundary) triggers the
  // reload-loop-on-resume bug. Cache is now only a fallback for genuinely
  // offline use, not the default response.
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request).then(response => {
        if (response.ok) {
          const toCache = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put("/", toCache));
        }
        return response;
      }).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match("/");
        return cached || Response.error();
      })
    );
    return;
  }

  // Static assets only: images, icons, woff fonts
  // CSS/JS are excluded above — only cache truly static binary assets here
  if (/\.(png|jpg|jpeg|svg|webp|ico|woff2?)(\?.*)?$/.test(e.request.url)) {
    e.respondWith(
      caches.match(e.request).then(cached => {
        if (cached) return cached;
        return fetch(e.request).then(response => {
          if (response.ok) {
            // Clone SYNCHRONOUSLY, right here, before returning the
            // response to the page. If clone() is deferred inside the
            // nested caches.open().then(...) below, it runs after the
            // response has already been handed back and its body may
            // already be locked/consumed — that's what was throwing
            // "Response body is already used".
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, responseToCache));
          }
          return response;
        });
      })
    );
  }
  // All other requests (API, etc.) — pass through with no caching
});
