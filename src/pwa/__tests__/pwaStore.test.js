import { test } from "node:test";
import assert from "node:assert/strict";
import { creerStorePwa, detecterEnvironnement, modeInstallation, serviceWorkerPossible } from "../pwaStore.js";

// Sprint 45 — store PWA : enregistrement, mise à jour explicite, hors connexion, installation, plateformes. Environnement entièrement simulé (aucun navigateur).
class Cible { constructor() { this.l = {}; } addEventListener(t, f) { (this.l[t] ||= []).push(f); } emit(t, e = {}) { (this.l[t] || []).forEach((f) => f(e)); } }
function monde({ production = true, controller = null, enLigne = true, standalone = false, ua = "Mozilla/5.0 Chrome/120", touch = 0, secure = true, enregistrement = "ok", complete = true } = {}) {
  const sw = new Cible(); sw.controller = controller;
  const win = new Cible(); win.isSecureContext = secure; win.timers = []; win.setInterval = (f, ms) => { win.timers.push([f, ms]); }; win.location = { rechargements: 0, reload() { this.rechargements++; } };
  win.document = Object.assign(new Cible(), { readyState: complete ? "complete" : "loading", visibilityState: "visible" });
  win.matchMedia = () => Object.assign(new Cible(), { matches: standalone });
  const registration = Object.assign(new Cible(), { waiting: null, installing: null, updates: 0, update() { this.updates++; return Promise.resolve(); } });
  const messages = []; registration.messagesWaiting = messages;
  const nav = { userAgent: ua, maxTouchPoints: touch, onLine: enLigne, serviceWorker: sw };
  sw.register = (url, opts) => (enregistrement === "ok" ? Promise.resolve(registration) : Promise.reject(new Error("refusé")));
  sw.demandes = []; const reg0 = sw.register; sw.register = (url, opts) => { sw.demandes.push([url, opts]); return reg0(url, opts); };
  return { win, nav, sw, registration, messages, store: creerStorePwa({ window: win, navigator: nav, production, swUrl: "/sw.js", scope: "/" }) };
}
const worker = (etat = "installing") => Object.assign(new Cible(), { state: etat });
const tick = () => new Promise((r) => setImmediate(r));

test("Plateformes — iPhone / iPad (y compris iPadOS en mode bureau) / Android / ordinateur ; Safari iOS distingué de Chrome iOS", () => {
  const iphone = detecterEnvironnement({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 });
  assert.deepEqual([iphone.ios, iphone.android, iphone.safariIos, iphone.os], [true, false, true, "ios"]);
  const ipad = detecterEnvironnement({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", maxTouchPoints: 5 });
  assert.equal(ipad.ios, true, "iPadOS se présente comme un Mac tactile");
  const mac = detecterEnvironnement({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", maxTouchPoints: 0 }); assert.equal(mac.ios, false);
  const chromeIos = detecterEnvironnement({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 });
  assert.deepEqual([chromeIos.ios, chromeIos.safariIos], [true, false]);
  const android = detecterEnvironnement({ userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" }); assert.deepEqual([android.android, android.ios, android.os], [true, false, "android"]);
  assert.equal(detecterEnvironnement().os, "autre"); assert.equal(detecterEnvironnement({ userAgent: null }).ios, false);
});

test("Installation — modes : installée / native / instructions iOS / indisponible (explication) ; jamais d'installation iOS présentée comme native", () => {
  const ios = { ios: true }, autre = { ios: false };
  assert.equal(modeInstallation({ standalone: true, canInstall: true, env: autre }), "installee");
  assert.equal(modeInstallation({ standalone: false, canInstall: true, env: autre }), "native");
  assert.equal(modeInstallation({ standalone: false, canInstall: false, env: ios }), "ios");
  assert.equal(modeInstallation({ standalone: false, canInstall: false, env: autre }), "indisponible");
  assert.equal(modeInstallation({ standalone: false, canInstall: false }), "indisponible");
});

test("Prérequis — le Service Worker n'est enregistré qu'en production, avec API disponible et contexte sécurisé (HTTPS ou localhost)", () => {
  assert.equal(serviceWorkerPossible({ production: true, hasServiceWorker: true, secureContext: true }), true);
  for (const o of [{ production: false, hasServiceWorker: true, secureContext: true }, { production: true, hasServiceWorker: false, secureContext: true }, { production: true, hasServiceWorker: true, secureContext: false }]) assert.equal(serviceWorkerPossible(o), false);
});

test("Développement (vite dev) : aucun enregistrement, aucun cache ; l'application fonctionne normalement", async () => {
  const m = monde({ production: false }); await m.store.demarrer();
  assert.equal(m.sw.demandes.length, 0); assert.equal(m.store.getSnapshot().supporte, false); assert.equal(m.store.getSnapshot().enregistre, false);
});

test("Enregistrement : URL et scope fournis, état « enregistré » ; échec d'enregistrement sans exception ni blocage ; attente du chargement de la page", async () => {
  const m = monde(); await m.store.demarrer();
  assert.deepEqual(m.sw.demandes, [["/sw.js", { scope: "/" }]]); assert.equal(m.store.getSnapshot().enregistre, true);
  const ko = monde({ enregistrement: "ko" }); assert.equal(await ko.store.demarrer(), null); assert.equal(ko.store.getSnapshot().enregistre, false);
  const tot = monde({ complete: false }); const p = tot.store.demarrer(); assert.equal(tot.sw.demandes.length, 0, "pas d'enregistrement avant l'événement load"); tot.win.emit("load"); await p; assert.equal(tot.sw.demandes.length, 1);
});

test("Première installation (aucun contrôleur) : « prêt hors connexion » ; PAS de mise à jour proposée, PAS de rechargement", async () => {
  const m = monde({ controller: null }); await m.store.demarrer();
  const w = worker(); m.registration.installing = w; m.registration.emit("updatefound"); w.state = "installed"; w.emit("statechange");
  const s = m.store.getSnapshot(); assert.equal(s.pretHorsConnexion, true); assert.equal(s.miseAJourDisponible, false);
  m.sw.emit("controllerchange"); assert.equal(m.win.location.rechargements, 0, "la prise de contrôle initiale ne recharge jamais la page");
});

test("Mise à jour : détectée, proposée (jamais appliquée seule) ; rechargement UNIQUEMENT après le clic « Mettre à jour », une seule fois", async () => {
  const m = monde({ controller: {} }); await m.store.demarrer();
  const w = worker(); m.registration.installing = w; m.registration.emit("updatefound"); w.state = "installed"; w.emit("statechange");
  assert.equal(m.store.getSnapshot().miseAJourDisponible, true);
  m.sw.emit("controllerchange"); assert.equal(m.win.location.rechargements, 0, "sans action de l'utilisateur : aucun rechargement, même si le contrôleur change");
  const messages = []; m.registration.waiting = { postMessage: (x) => messages.push(x) };
  assert.deepEqual(messages, [], "rien n'est envoyé au SW tant que l'utilisateur n'a pas cliqué");
  assert.equal(m.store.appliquerMiseAJour(), true); assert.deepEqual(messages, [{ type: "SKIP_WAITING" }]);
  m.sw.emit("controllerchange"); m.sw.emit("controllerchange"); assert.equal(m.win.location.rechargements, 1);
});

test("Mise à jour : « Plus tard » masque la bannière sans rien appliquer ; mise à jour déjà en attente au chargement signalée ; appliquer sans version en attente → false", async () => {
  const m = monde({ controller: {} }); m.registration.waiting = { postMessage() {} }; await m.store.demarrer();
  assert.equal(m.store.getSnapshot().miseAJourDisponible, true, "version en attente détectée au chargement");
  m.store.reporterMiseAJour(); assert.equal(m.store.getSnapshot().miseAJourDisponible, false);
  const vide = monde({ controller: {} }); await vide.store.demarrer(); assert.equal(vide.store.appliquerMiseAJour(), false);
});

test("Vérification périodique : à chaque retour au premier plan et toutes les heures ; une erreur réseau n'interrompt rien", async () => {
  const m = monde({ controller: {} }); await m.store.demarrer();
  assert.deepEqual(m.win.timers.map((t) => t[1]), [3600000]);
  m.win.document.emit("visibilitychange"); m.win.timers[0][0](); assert.equal(m.registration.updates, 2);
  m.registration.update = () => Promise.reject(new Error("hors ligne")); assert.doesNotThrow(() => m.win.document.emit("visibilitychange"));
});

test("Hors connexion : l'état suit les événements online / offline", async () => {
  const m = monde({ enLigne: false }); assert.equal(m.store.getSnapshot().enLigne, false); await m.store.demarrer();
  m.win.emit("online"); assert.equal(m.store.getSnapshot().enLigne, true); m.win.emit("offline"); assert.equal(m.store.getSnapshot().enLigne, false);
});

test("Installation native : beforeinstallprompt conservé (pas de prompt automatique) ; le prompt n'apparaît qu'au clic ; refus / acceptation ; appinstalled", async () => {
  const m = monde(); await m.store.demarrer();
  let prompts = 0, evite = false; const e = { preventDefault() { evite = true; }, prompt: async () => { prompts++; }, userChoice: Promise.resolve({ outcome: "accepted" }) };
  m.win.emit("beforeinstallprompt", e);
  assert.equal(evite, true); assert.equal(prompts, 0, "aucun prompt tant que l'utilisateur n'a pas cliqué"); assert.equal(m.store.getSnapshot().modeInstallation, "native");
  assert.equal(await m.store.installer(), "acceptee"); assert.equal(prompts, 1); assert.equal(m.store.getSnapshot().installable, false);
  assert.equal(await m.store.installer(), "explication", "plus d'événement : explication adaptée");
  m.win.emit("appinstalled"); assert.equal(m.store.getSnapshot().standalone, true); assert.equal(m.store.getSnapshot().modeInstallation, "installee");
  const refus = monde(); await refus.store.demarrer(); refus.win.emit("beforeinstallprompt", { preventDefault() {}, prompt: async () => {}, userChoice: Promise.resolve({ outcome: "dismissed" }) }); assert.equal(await refus.store.installer(), "refusee");
});

test("Mode standalone détecté (display-mode et navigator.standalone iOS) ; iOS sans prompt : instructions Safari", () => {
  assert.equal(monde({ standalone: true }).store.getSnapshot().standalone, true);
  const ios = monde({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", touch: 5 });
  assert.equal(ios.store.getSnapshot().modeInstallation, "ios"); ios.nav.standalone = true;
  const apres = creerStorePwa({ window: ios.win, navigator: ios.nav, production: true }); assert.equal(apres.getSnapshot().modeInstallation, "installee");
  assert.equal(monde().store.getSnapshot().modeInstallation, "indisponible");
});

test("Abonnement : les écouteurs sont notifiés des changements et peuvent se désabonner", async () => {
  const m = monde(); let n = 0; const off = m.store.subscribe(() => n++); await m.store.demarrer(); const avant = n; assert.ok(avant >= 1);
  off(); m.win.emit("offline"); assert.equal(n, avant);
});
