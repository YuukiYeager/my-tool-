/* MyToolz PWA Service Worker — Fast Repeat Opens & Stale-While-Revalidate */
const CACHE_NAME = "mytoolz-v6.0.1";
const APP_SHELL = [
  "/",
  "/static/styles.css?v=6.0.1",
  "/static/preview.js?v=6.0.1",
  "/static/app.js?v=6.0.1",
  "/static/study_tools.js?v=6.0.1",
  "/static/extra_tools.js?v=6.0.1",
  "/static/plus_tools.js?v=6.0.1",
  "/static/manifest.json",
  "/static/mytool-icon-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (req.destination === "worker" || url.pathname.includes("pdf.worker")) return;

  // Navigation (HTML): network-first with instant cache fallback if offline/slow
  if (req.mode === "navigate" || url.pathname === "/") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match("/")))
    );
    return;
  }

  // Static assets: cache-first for versioned ?v= assets, stale-while-revalidate for others
  if (url.pathname.startsWith("/static/")) {
    const isVersioned = url.searchParams.has("v");
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached && isVersioned) return cached;
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || netPromise;
      })
    );
  }
});
