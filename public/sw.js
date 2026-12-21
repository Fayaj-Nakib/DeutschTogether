// Minimal PWA service worker for the static-export app shell.
//
// Scope, honestly: this caches the app shell (HTML/JS/CSS/icons) so the
// site still loads and navigates offline. It does NOT cache or sync
// Supabase data -- lessons, progress, flashcards etc. still need a network
// connection. That tradeoff is intentional for the MVP (see docs/ROADMAP.md
// for an offline-data-sync upgrade path) rather than something to silently
// paper over.
// v3 keeps cache writes alive until they settle and retires only our own
// older shell caches. It does not add offline learner-data storage.
const CACHE_PREFIX = "deutschtogether-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const SHELL_PATHS = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_PATHS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function remember(event, response) {
  if (response.ok) {
    // Clone before returning the response to the browser: its body may
    // already be consumed by the time caches.open() resolves.
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {}));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never cache Supabase API calls
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => remember(event, response))
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/")))
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => remember(event, response))
      )
    );
  }
});
