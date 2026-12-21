// Minimal PWA service worker for the static-export app shell.
//
// Scope, honestly: this caches the app shell (HTML/JS/CSS/icons) so the
// site still loads and navigates offline. It does NOT cache or sync
// Supabase data -- lessons, progress, flashcards etc. still need a network
// connection. That tradeoff is intentional for the MVP (see docs/ROADMAP.md
// for an offline-data-sync upgrade path) rather than something to silently
// paper over.
// v2: bumped for the brand refresh (new icons/manifest colors) -- the
// /icons/ fetch handler below is cache-first with static (non-hashed)
// filenames, so an already-installed PWA would otherwise keep serving the
// old icon PNGs forever; bumping this forces the activate handler to drop
// the stale v1 cache and recache under the new name.
const CACHE_NAME = "deutschtogether-shell-v2";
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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never cache Supabase API calls
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/")))
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
            return response;
          })
      )
    );
  }
});
