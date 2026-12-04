const CACHE_VERSION = "deltav-static-v2";
const STATIC_ASSETS = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/images/portal-studio.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => undefined)
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_VERSION)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache API responses, private user media, exports, auth, or billing data
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/owner") ||
    url.pathname.startsWith("/dashboard") ||
    url.pathname.startsWith("/editor") ||
    url.pathname.startsWith("/settings")
  ) {
    if (request.mode === "navigate") {
      event.respondWith(
        fetch(request).catch(() => caches.match("/offline"))
      );
    }
    return;
  }

  // Navigation requests fall back to /offline when network is unavailable
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline"))
    );
    return;
  }

  // Cache-first only for safe immutable public images/icons (never cache Next.js chunks in localhost dev)
  const isLocalHost =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const isSafeStatic =
    (!isLocalHost && url.pathname.startsWith("/_next/static/")) ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/images/");

  if (isSafeStatic) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              caches
                .open(CACHE_VERSION)
                .then((c) => c.put(request, clone))
                .catch(() => undefined);
            }
            return res;
          })
      )
    );
  }
});
