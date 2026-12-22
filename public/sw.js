const CACHE_VERSION = "m3u8-dl-v2";
const BASE_PATH = new URL(self.registration.scope).pathname.replace(/\/+$/, "");

function withBase(path) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return BASE_PATH ? `${BASE_PATH}${normalized}` : normalized;
}

const APP_ROOT_URL = BASE_PATH || "/";
const OFFLINE_URL = withBase("/offline");
const PRECACHE_URLS = [
  OFFLINE_URL,
  withBase("/icon"),
  withBase("/apple-icon"),
  withBase("/pwa-icon/192"),
  withBase("/pwa-icon/512"),
];

function isUrlInScope(urlString, scopeString) {
  if (scopeString.endsWith("/")) {
    return urlString.startsWith(scopeString);
  }
  return (
    urlString === scopeString ||
    urlString.startsWith(`${scopeString}/`) ||
    urlString.startsWith(`${scopeString}?`) ||
    urlString.startsWith(`${scopeString}#`)
  );
}

const SERVER_DOWN_STATUSES = new Set([502, 503, 504]);

function fallbackOfflineHtml() {
  const homeUrl = APP_ROOT_URL;
  const settingsUrl = withBase("/settings");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offline · m3u8 Downloader</title>
<style>
  :root { color-scheme: dark light; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 1.5rem; font-family: system-ui, -apple-system, sans-serif;
    background: #090d16; color: #f8fafc;
  }
  .card {
    max-width: 30rem; width: 100%; border-radius: 1rem; padding: 1.75rem;
    border: 1px solid rgba(239, 68, 68, 0.3);
    background: rgba(127, 29, 29, 0.22); backdrop-filter: blur(12px);
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  }
  h1 { margin: 0 0 0.5rem; font-size: 1.25rem; font-weight: 600; color: #fecaca; }
  p { margin: 0 0 1.25rem; font-size: 0.92rem; line-height: 1.55; color: #cbd5e1; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  button, a {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
    border-radius: 0.5rem; padding: 0.5rem 0.9rem; font-size: 0.85rem; font-weight: 500;
    cursor: pointer; text-decoration: none; border: 1px solid rgba(255,255,255,0.16);
    background: rgba(255,255,255,0.08); color: #f8fafc;
  }
  button.primary { background: #6366f1; border-color: #818cf8; }
  button:hover, a:hover { filter: brightness(1.1); }
</style>
</head>
<body>
  <main class="card" role="alert">
    <h1>Server or network unavailable</h1>
    <p>m3u8 Downloader could not connect right now. Check your internet connection or make sure the server container is running, then try again.</p>
    <div class="actions">
      <button class="primary" onclick="location.reload()">Retry</button>
      <a href="${homeUrl}">Go home</a>
      <a href="${settingsUrl}">Settings</a>
    </div>
  </main>
</body>
</html>`;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: "no-store" }).then((response) => {
            if (response.ok) return cache.put(url, response);
          }),
        ),
      );
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("m3u8-dl-") && key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(pathname) {
  const rel = BASE_PATH && pathname.startsWith(BASE_PATH)
    ? pathname.slice(BASE_PATH.length)
    : pathname;
  if (
    rel.includes("/webpack-hmr") ||
    rel.includes("hot-update") ||
    rel.startsWith("/_next/static/development/")
  ) {
    return false;
  }
  return (
    rel.startsWith("/_next/static/") ||
    rel.startsWith("/pwa-icon/") ||
    rel === "/icon" ||
    rel === "/apple-icon" ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(rel)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const apiPrefix = withBase("/api/");
  if (url.pathname.startsWith(apiPrefix)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (SERVER_DOWN_STATUSES.has(response.status)) {
            const cachedOffline = await caches.match(OFFLINE_URL);
            if (cachedOffline) return cachedOffline;
            return new Response(fallbackOfflineHtml(), {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
          if (response.ok && url.pathname === OFFLINE_URL) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(OFFLINE_URL, clone));
          }
          return response;
        })
        .catch(async () => {
          const cachedOffline = await caches.match(OFFLINE_URL);
          if (cachedOffline) return cachedOffline;
          return new Response(fallbackOfflineHtml(), {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }),
    );
    return;
  }

  if (!isStaticAsset(url.pathname)) return;

  const isImmutableNextAsset = url.pathname.includes("/_next/static/");
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached && isImmutableNextAsset) return cached;

      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "CLEAR_CACHE") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith("m3u8-dl-"))
              .map((key) => caches.delete(key)),
          ),
        )
        .then(() => {
          event.ports?.[0]?.postMessage({ ok: true });
        }),
    );
    return;
  }

  if (data.type === "SHOW_NOTIFICATION" && data.title) {
    event.waitUntil(
      self.registration.showNotification(data.title, data.options || {}),
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl =
    event.action === "save" && data.fileUrl
      ? data.fileUrl
      : data.url || self.registration.scope;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        if (event.action === "save" && data.fileUrl) {
          return self.clients.openWindow(targetUrl);
        }
        const scope = self.registration.scope;
        for (const client of clients) {
          if (isUrlInScope(client.url, scope) && "focus" in client) {
            return client.focus().then((focused) => {
              if (
                focused &&
                "navigate" in focused &&
                data.url &&
                focused.url !== data.url
              ) {
                return focused.navigate(data.url).catch(() => focused);
              }
              return focused;
            });
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
