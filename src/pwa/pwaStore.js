// ─── PWA · pwaStore ─────────────────────────────────────────────────────────
// Sprint 45 — état et actions PWA (enregistrement du Service Worker, mises à jour, hors connexion, installation). Aucun React ici : l'environnement
// (window, navigator, document) est injecté, ce qui rend le module testable sous Node. INDÉPENDANT de la logique métier et de la persistance des études :
// il ne lit ni n'écrit localStorage / IndexedDB et ne touche à aucune donnée utilisateur.

// Détection de la plateforme pour l'aide à l'installation (iOS ne propose pas de prompt natif : installation via Safari › Partager).
export function detecterEnvironnement({ userAgent = "", maxTouchPoints = 0 } = {}) {
  const ua = String(userAgent);
  const iosClassique = /iPhone|iPad|iPod/.test(ua);
  const ipadOsEnModeBureau = /Macintosh/.test(ua) && maxTouchPoints > 1;   // iPadOS 13+ se présente comme un Mac
  const ios = iosClassique || ipadOsEnModeBureau;
  const android = /Android/.test(ua);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Android/.test(ua);
  return { os: ios ? "ios" : android ? "android" : "autre", ios, android, safariIos: ios && safari };
}

// Mode d'installation proposé à l'utilisateur : "installee" | "native" (prompt du navigateur) | "ios" (instructions Safari) | "indisponible" (explication).
export function modeInstallation({ standalone, canInstall, env }) {
  if (standalone) return "installee";
  if (canInstall) return "native";
  if (env && env.ios) return "ios";
  return "indisponible";
}

export function serviceWorkerPossible({ production, hasServiceWorker, secureContext }) {
  return !!(production && hasServiceWorker && secureContext);
}

export function creerStorePwa(environnement) {
  const { window: win, navigator: nav, production = false, swUrl = "sw.js", scope = "./" } = environnement;
  const listeners = new Set();
  let reg = null;
  let installPrompt = null;
  let miseAJourDemandee = false;
  let rechargement = false;
  const env = detecterEnvironnement({ userAgent: nav && nav.userAgent, maxTouchPoints: nav && nav.maxTouchPoints });
  const lireStandalone = () => !!((win.matchMedia && win.matchMedia("(display-mode: standalone)").matches) || (nav && nav.standalone === true));

  let etat = {
    supporte: serviceWorkerPossible({ production, hasServiceWorker: !!(nav && nav.serviceWorker), secureContext: !!win.isSecureContext }),
    enregistre: false,
    pretHorsConnexion: false,
    miseAJourDisponible: false,
    enLigne: nav ? nav.onLine !== false : true,
    standalone: lireStandalone(),
    installable: false,
    plateforme: env,
    modeInstallation: "indisponible",
  };
  const recalcul = () => { etat = { ...etat, modeInstallation: modeInstallation({ standalone: etat.standalone, canInstall: etat.installable, env }) }; };
  recalcul();
  const maj = (patch) => { etat = { ...etat, ...patch }; recalcul(); listeners.forEach((l) => l()); };

  function suivre(registration) {
    reg = registration;
    maj({ enregistre: true });
    // Une version déjà installée et en attente (rechargement de la page avec une mise à jour prête).
    if (registration.waiting && nav.serviceWorker.controller) maj({ miseAJourDisponible: true });
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state !== "installed") return;
        // installed + contrôleur déjà présent → mise à jour prête (jamais appliquée automatiquement) ; sans contrôleur → première installation : shell disponible hors connexion.
        if (nav.serviceWorker.controller) maj({ miseAJourDisponible: true });
        else maj({ pretHorsConnexion: true });
      });
    });
  }

  function verifierMiseAJour() { if (reg && reg.update) reg.update().catch(() => {}); }

  function demarrer() {
    if (win.addEventListener) {
      win.addEventListener("online", () => maj({ enLigne: true }));
      win.addEventListener("offline", () => maj({ enLigne: false }));
      win.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; maj({ installable: true }); });
      win.addEventListener("appinstalled", () => { installPrompt = null; maj({ installable: false, standalone: true }); });
    }
    if (win.matchMedia) {
      const mq = win.matchMedia("(display-mode: standalone)");
      if (mq && mq.addEventListener) mq.addEventListener("change", () => maj({ standalone: lireStandalone() }));
    }
    if (!etat.supporte) return Promise.resolve(null);
    const enregistrer = () =>
      nav.serviceWorker.register(swUrl, { scope }).then((r) => {
        suivre(r);
        if (nav.serviceWorker.addEventListener) {
          nav.serviceWorker.addEventListener("controllerchange", () => {
            // Rechargement UNIQUEMENT après un clic explicite sur « Mettre à jour » (jamais lors de la première prise de contrôle).
            if (miseAJourDemandee && !rechargement) { rechargement = true; win.location.reload(); }
          });
        }
        if (win.document && win.document.addEventListener) win.document.addEventListener("visibilitychange", () => { if (win.document.visibilityState === "visible") verifierMiseAJour(); });
        if (win.setInterval) win.setInterval(verifierMiseAJour, 60 * 60 * 1000);
        return r;
      }).catch(() => null);   // échec d'enregistrement : l'application fonctionne normalement, sans mode hors connexion
    if (win.document && win.document.readyState === "complete") return enregistrer();
    return new Promise((resolve) => win.addEventListener("load", () => resolve(enregistrer()), { once: true }));
  }

  return {
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    getSnapshot() { return etat; },
    demarrer,
    // Action explicite de l'utilisateur : active la version en attente ; le rechargement a lieu à l'événement controllerchange.
    appliquerMiseAJour() {
      if (!reg || !reg.waiting) return false;
      miseAJourDemandee = true;
      reg.waiting.postMessage({ type: "SKIP_WAITING" });
      return true;
    },
    reporterMiseAJour() { maj({ miseAJourDisponible: false }); },
    fermerPretHorsConnexion() { maj({ pretHorsConnexion: false }); },
    // Installation : prompt natif quand le navigateur le fournit ; sinon l'interface affiche une explication adaptée (iOS, navigateur sans prompt).
    async installer() {
      if (!installPrompt) return "explication";
      const prompt = installPrompt;
      installPrompt = null;
      maj({ installable: false });
      await prompt.prompt();
      const choix = prompt.userChoice ? await prompt.userChoice : { outcome: "dismissed" };
      return choix.outcome === "accepted" ? "acceptee" : "refusee";
    },
  };
}
