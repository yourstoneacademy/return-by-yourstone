/* Return by YourStone — Service Worker (Sprint 45)
 *
 * Rôle : pré-cacher le SHELL de l'application (HTML, JS, CSS, icônes, manifest) pour la démarrer hors connexion après un premier chargement en ligne.
 * Ce fichier est un modèle : au build, tools/vite-plugin-return-sw.js remplace REVISION et PRECACHE_URLS par la liste réelle des fichiers générés (empreinte comprise).
 *
 * Règles (non négociables) :
 *  - AUCUNE donnée utilisateur dans ce cache : le Service Worker n'accède ni à localStorage ni à IndexedDB ; il ne met en cache que des fichiers statiques de l'application.
 *  - Seules les requêtes GET de la même origine, présentes dans la liste de pré-cache (ou les navigations vers le shell), sont servies par le cache ; tout le reste (API, POST,
 *    autres origines, fichiers inconnus) passe au réseau sans interception ni mise en cache.
 *  - Aucun skipWaiting automatique : une nouvelle version reste « en attente » jusqu'à ce que l'utilisateur choisisse « Mettre à jour » (message SKIP_WAITING).
 *  - À l'activation, les anciens caches « return-shell-* » sont supprimés ; les données de l'utilisateur ne sont jamais touchées.
 */
const REVISION = "__SW_REVISION__";
const PRECACHE_URLS = /*__SW_PRECACHE__*/ [];
const CACHE_PREFIX = "return-shell-";
const CACHE_NAME = CACHE_PREFIX + REVISION;
const SCOPE_URL = self.registration.scope;
const absolute = (path) => new URL(path, SCOPE_URL).href;
const PRECACHE_HREFS = new Set(PRECACHE_URLS.map(absolute));
const SHELL_HREF = absolute("./");

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // cache: "reload" → on pré-cache les octets du serveur, jamais une copie du cache HTTP du navigateur. Si un fichier échoue, l'installation échoue et l'ancienne version reste active.
      cache.addAll(PRECACHE_URLS.map((path) => new Request(absolute(path), { cache: "reload" })))
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "GET_VERSION" && event.source) event.source.postMessage({ type: "VERSION", revision: REVISION, cache: CACHE_NAME });
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(shell(request));
    return;
  }
  if (PRECACHE_HREFS.has(url.origin + url.pathname)) event.respondWith(cacheFirst(request, url));
});

// Navigation : le shell pré-caché (même version que les fichiers hachés pré-cachés) ; réseau seulement s'il est absent du cache.
async function shell(request) {
  const cached = await caches.match(SHELL_HREF, { cacheName: CACHE_NAME });
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch (e) {
    return new Response("Return by YourStone — hors connexion. Rouvrez l'application une fois en ligne pour la rendre disponible hors connexion.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function cacheFirst(request, url) {
  const cached = await caches.match(url.origin + url.pathname, { cacheName: CACHE_NAME });
  return cached || fetch(request);
}
