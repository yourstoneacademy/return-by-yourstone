import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { listePrecache, empreinte, injecterServiceWorker } from "../../../tools/vite-plugin-return-sw.js";

// Sprint 45 — Service Worker : plugin d'injection (pur) + comportement réel du script exécuté dans un bac à sable avec un faux CacheStorage.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const modele = readFileSync(join(racine, "public", "sw.js"), "utf8");
const FICHIERS = ["index.html", "assets/index-AbC123.js", "assets/index-XyZ789.css", "icons/return-192.png", "manifest.webmanifest", "favicon.ico", "sw.js", "assets/index-AbC123.js.map", "icons/README.txt"];

test("Plugin — liste de pré-cache : shell « ./ » + fichiers du build, sans sw.js, sourcemaps ni README ; triée et sans doublon", () => {
  const l = listePrecache(FICHIERS);
  assert.equal(l[0], "./");
  assert.deepEqual(l.slice(1), ["assets/index-AbC123.js", "assets/index-XyZ789.css", "favicon.ico", "icons/return-192.png", "index.html", "manifest.webmanifest"]);
  assert.ok(!l.includes("sw.js") && !l.some((f) => f.endsWith(".map") || f.endsWith("README.txt")));
  assert.deepEqual(listePrecache(["a\\b.js"]).slice(1), ["a/b.js"], "séparateurs normalisés");
});

test("Plugin — l'empreinte change dès qu'un fichier (chemin ou contenu) change et reste stable sinon", () => {
  const base = [["index.html", Buffer.from("A")], ["assets/x.js", Buffer.from("B")]];
  const h = empreinte(base);
  assert.match(h, /^[0-9a-f]{12}$/);
  assert.equal(empreinte(base.map(([p, c]) => [p, Buffer.from(c)])), h);
  assert.notEqual(empreinte([["index.html", Buffer.from("A")], ["assets/x.js", Buffer.from("C")]]), h);
  assert.notEqual(empreinte([["index.html", Buffer.from("A")], ["assets/y.js", Buffer.from("B")]]), h);
});

test("Plugin — injection : révision et liste remplacées, script valide ; modèle invalide refusé", () => {
  const src = injecterServiceWorker(modele, listePrecache(FICHIERS), "abc123def456");
  assert.ok(src.includes('const REVISION = "abc123def456";') && !src.includes("__SW_REVISION__") && !src.includes("__SW_PRECACHE__"));
  assert.doesNotThrow(() => new vm.Script(src));
  assert.throws(() => injecterServiceWorker("const x = 1;", [], "r"), /Modèle de service worker invalide/);
});

// ── Bac à sable : exécute le vrai sw.js avec un faux self / caches ─────────────────────────────────────────────────────────────
function creerBacASable({ revision = "r1", liste = ["./", "index.html", "assets/app.js", "manifest.webmanifest"], caches: cachesInit = {}, fetchImpl } = {}) {
  const magasin = new Map(Object.entries(cachesInit).map(([nom, urls]) => [nom, new Map(urls.map((u) => [u, { corps: `cache:${u}` }]))]));
  const appels = { fetch: [], skipWaiting: 0, claim: 0 };
  const handlers = {};
  const reseau = fetchImpl || (async (req) => { appels.fetch.push(req.url || String(req)); return { corps: `reseau:${req.url || req}` }; });
  const cacheApi = (nom) => ({
    async addAll(requetes) { for (const r of requetes) { const rep = await reseau(r); if (rep.erreur) throw new Error("addAll"); magasin.get(nom).set(r.url, rep); } },
    async match(url) { return magasin.get(nom).get(typeof url === "string" ? url : url.url); },
  });
  const caches = {
    async open(nom) { if (!magasin.has(nom)) magasin.set(nom, new Map()); return cacheApi(nom); },
    async keys() { return [...magasin.keys()]; },
    async delete(nom) { return magasin.delete(nom); },
    async match(url, opts) { const m = magasin.get(opts && opts.cacheName); return m ? m.get(typeof url === "string" ? url : url.url) : undefined; },
  };
  const self = {
    registration: { scope: "https://app.test/" },
    location: { origin: "https://app.test" },
    clients: { async claim() { appels.claim++; } },
    skipWaiting() { appels.skipWaiting++; },
    addEventListener(type, fn) { handlers[type] = fn; },
  };
  class Request { constructor(url, init) { this.url = url; Object.assign(this, init); } }
  class Response { constructor(corps, init) { this.corps = corps; Object.assign(this, init); } }
  const src = injecterServiceWorker(modele, liste, revision);
  vm.runInNewContext(src, { self, caches, fetch: reseau, Request, Response, URL, Promise, Set, Map });
  const evenement = (extra) => { const e = { waits: [], waitUntil(p) { this.waits.push(p); }, respondWith(p) { this.reponse = p; this.repondu = true; }, ...extra }; return e; };
  return { magasin, appels, handlers, evenement };
}
const req = (url, mode = "cors", method = "GET") => ({ url, mode, method });

test("SW — installation : pré-cache complet dans « return-shell-<révision> » ; AUCUN skipWaiting automatique", async () => {
  const sw = creerBacASable({ revision: "r1" });
  const e = sw.evenement(); sw.handlers.install(e); await Promise.all(e.waits);
  assert.deepEqual([...sw.magasin.keys()], ["return-shell-r1"]);
  assert.deepEqual([...sw.magasin.get("return-shell-r1").keys()].sort(), ["https://app.test/", "https://app.test/assets/app.js", "https://app.test/index.html", "https://app.test/manifest.webmanifest"]);
  assert.equal(sw.appels.skipWaiting, 0, "la nouvelle version attend l'action de l'utilisateur");
});

test("SW — installation atomique : un fichier qui échoue fait échouer l'installation (l'ancienne version reste active)", async () => {
  const sw = creerBacASable({ fetchImpl: async (r) => (String(r.url).endsWith("app.js") ? { erreur: true } : { corps: "ok" }) });
  const e = sw.evenement(); sw.handlers.install(e);
  await assert.rejects(Promise.all(e.waits));
});

test("SW — activation : suppression des anciens caches « return-shell-* » uniquement, autres caches intacts, prise de contrôle", async () => {
  const sw = creerBacASable({ revision: "r2", caches: { "return-shell-r1": ["x"], "return-shell-r0": ["y"], "return-shell-r2": ["z"], "autre-application": ["w"] } });
  const e = sw.evenement(); sw.handlers.activate(e); await Promise.all(e.waits);
  assert.deepEqual([...sw.magasin.keys()].sort(), ["autre-application", "return-shell-r2"]);
  assert.equal(sw.appels.claim, 1);
});

test("SW — messages : SKIP_WAITING active la version en attente ; GET_VERSION répond ; message inconnu ignoré", () => {
  const sw = creerBacASable({ revision: "r9" });
  const reponses = [];
  sw.handlers.message({ data: { type: "SKIP_WAITING" } }); assert.equal(sw.appels.skipWaiting, 1);
  sw.handlers.message({ data: { type: "AUTRE" } }); sw.handlers.message({ data: null }); sw.handlers.message({}); assert.equal(sw.appels.skipWaiting, 1);
  sw.handlers.message({ data: { type: "GET_VERSION" }, source: { postMessage: (m) => reponses.push(m) } });
  assert.deepEqual(JSON.parse(JSON.stringify(reponses)), [{ type: "VERSION", revision: "r9", cache: "return-shell-r9" }]);   // JSON : objets créés dans un autre contexte V8
});

test("SW — fetch : navigation → shell pré-caché (même avec requête ?source=pwa) ; ressource pré-cachée → cache d'abord ; hors réseau le shell démarre", async () => {
  const sw = creerBacASable({ revision: "r1" });
  let e = sw.evenement(); sw.handlers.install(e); await Promise.all(e.waits);
  sw.appels.fetch.length = 0;
  e = sw.evenement({ request: req("https://app.test/?source=pwa", "navigate") }); sw.handlers.fetch(e);
  assert.equal((await e.reponse).corps, "reseau:https://app.test/", "le shell pré-caché est la copie récupérée à l'installation");
  e = sw.evenement({ request: req("https://app.test/assets/app.js") }); sw.handlers.fetch(e);
  assert.equal(e.repondu, true); await e.reponse;
  assert.deepEqual(sw.appels.fetch, [], "aucun accès réseau après le pré-cache : navigation et ressource servies localement (mode hors connexion)");
});

test("SW — fetch : jamais d'interception des POST, des autres origines, des fichiers inconnus ni du SW lui-même (aucun cache de données)", async () => {
  const sw = creerBacASable();
  const e0 = sw.evenement(); sw.handlers.install(e0); await Promise.all(e0.waits);
  for (const r of [req("https://app.test/assets/app.js", "cors", "POST"), req("https://api.anthropic.com/v1/messages", "cors", "GET"), req("https://app.test/api/etudes", "cors", "GET"), req("https://app.test/sw.js", "cors", "GET"), req("https://app.test/donnees-utilisateur.json")]) {
    const e = sw.evenement({ request: r }); sw.handlers.fetch(e); assert.equal(e.repondu, undefined, `${r.method} ${r.url}`);
  }
});

test("SW — navigation avant pré-cache et réseau coupé : réponse 503 explicite (pas d'écran d'erreur navigateur) ; réseau disponible : passe au réseau", async () => {
  const hors = creerBacASable({ fetchImpl: async () => { throw new Error("hors ligne"); } });
  let e = hors.evenement({ request: req("https://app.test/", "navigate") }); hors.handlers.fetch(e);
  const r = await e.reponse; assert.equal(r.status, 503); assert.match(r.corps, /hors connexion/);
  const en = creerBacASable(); e = en.evenement({ request: req("https://app.test/", "navigate") }); en.handlers.fetch(e);
  assert.equal((await e.reponse).corps, "reseau:https://app.test/");
});

test("SW — texte source : aucun accès aux données utilisateur ni stockage hors Cache ; skipWaiting uniquement dans le gestionnaire de message ; pas d'écriture de cache à l'exécution", () => {
  const code = modele.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|IDBDatabase|document\.cookie/);
  assert.doesNotMatch(code, /cache\.put\(|\.put\(/, "aucun cache dynamique : uniquement le pré-cache de l'installation");
  const n = (code.match(/skipWaiting\(\)/g) || []).length;
  assert.equal(n, 1); assert.match(code, /SKIP_WAITING"\)\s*self\.skipWaiting\(\)/);
  assert.match(code, /request\.method !== "GET"\) return/); assert.match(code, /url\.origin !== self\.location\.origin\) return/);
  assert.match(code, /n\.startsWith\(CACHE_PREFIX\) && n !== CACHE_NAME/);
});
