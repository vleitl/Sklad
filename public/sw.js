/* Service worker skladu: offline režim pro obrazovku výdeje.
 * - statické soubory aplikace: nejdřív z mezipaměti
 * - stránky: nejdřív ze sítě; bez sítě uložená verze /vydej, jinak offline.html
 * - API se necachuje (výdeje drží offline fronta v IndexedDB)
 * Při změně tohoto souboru zvyšte VERSION. */
const VERSION = "v2";
const STATIC_CACHE = `sklad-static-${VERSION}`;
const PAGE_CACHE = `sklad-pages-${VERSION}`;
const OFFLINE_PAGES = ["/vydej"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.addAll(["/offline.html", "/icons/icon-192.png", "/manifest.webmanifest"]),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== STATIC_CACHE && k !== PAGE_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/brand/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode === "navigate") {
    // Odhlášení / přihlášení: zahodit uloženou stránku předchozího uživatele.
    if (url.pathname === "/login") {
      event.waitUntil(caches.delete(PAGE_CACHE));
      return;
    }
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected && OFFLINE_PAGES.includes(url.pathname)) {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(async () => {
          const page = OFFLINE_PAGES.includes(url.pathname) ? await caches.match(url.pathname) : undefined;
          return page || (await caches.match("/offline.html")) || Response.error();
        }),
    );
  }
});
