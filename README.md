# Return by YourStone

Application React (Vite) d'analyse d'investissement immobilier en SCI à l'IS : mode **Projection** (simulation sur hypothèses)
et mode **Rétrospectif** (saisie comptable année par année). Projet autonome : il ne dépend d'aucune session d'IA.

## Prérequis
- Node.js ≥ 18 et npm (vérifié avec Node v22.23.4).
- Pour les recettes navigateur (optionnelles, hors `npm test`) : Python 3 + `pip install playwright && playwright install chromium`.

## Installation, lancement, tests, build
    npm ci                      # installation propre (package-lock.json fourni)
    npm run dev                 # serveur de développement (http://localhost:5173)
    npm test                    # 1322 tests (node --test), 0 ignoré à la livraison du Sprint 45
    npm run build               # build de production (dossier dist/, non livré) : génère aussi dist/sw.js (liste de pré-cache + révision)
    npm run preview             # sert dist/ en local (http://localhost:4173) : c'est ici qu'on teste la PWA (le Service Worker n'est PAS enregistré avec « npm run dev »)

## Application installable (PWA) — Sprint 45
Return by YourStone est une Progressive Web App : installable, lancée en mode autonome (standalone), et capable de démarrer **hors connexion après un premier chargement en ligne**.
- **Fichiers** : `public/manifest.webmanifest`, `public/sw.js` (modèle du Service Worker), `public/icons/` (pack logo Return rose, voir `public/icons/README.txt`), `tools/vite-plugin-return-sw.js` (injecte au build la liste des fichiers à pré-cacher et une révision calculée dans `dist/sw.js`), `src/pwa/` (store d'état, notifications, bouton d'installation). Aucune dépendance ajoutée.
- **Cache** : uniquement le *shell* (HTML, JS, CSS, icônes, manifest) dans `return-shell-<révision>`. Jamais de données d'études : elles restent dans le stockage local existant, que le Service Worker n'utilise pas. Les requêtes POST, vers d'autres origines (IA) ou vers des fichiers non pré-cachés passent au réseau sans interception.
- **Mise à jour** : une nouvelle version est installée en arrière-plan puis *proposée* (« Une nouvelle version de Return by YourStone est disponible. [Mettre à jour] ») ; elle n'est activée — et la page rechargée — qu'après le clic. Les anciens caches sont supprimés à l'activation. Les études ne sont jamais touchées.
- **Hors connexion** : l'application, les calculs et les études fonctionnent ; l'analyse par IA exige une connexion (message explicite). Un bandeau « Hors connexion » s'affiche.
- **Installer** : Chrome / Edge (ordinateur, Android) : bouton « Installer l'application » du menu latéral ou icône d'installation de la barre d'adresse. iPhone / iPad : Safari › Partager › « Sur l'écran d'accueil » (pas de prompt natif sur iOS ; le bouton affiche ces instructions).
- **Déploiement** : HTTPS obligatoire (localhost accepté). Vercel convient sans configuration supplémentaire (`/sw.js` et `/manifest.webmanifest` y sont servis sans cache long) ; si un autre hébergeur est utilisé, `sw.js`, `index.html` et le manifest ne doivent pas être mis en cache durablement. Détails : `RAPPORT_SPRINT_45.md`.
- **Recettes** : `recette/sprint45/` (`recette45_pwa.py`, `recette45_ui.py`, `serve.py`).

## Onglet Flux de trésorerie (Sprint 30)
Deux vues (Synthèse par défaut / Détail comptable) et une année analysée, sur le modèle de Performance (Sprint 28). Détails : `CONTINUATION_IA.md` §4.

## Fonction d'export (Sprint 29)
Bouton « Exporter HTML » sur les sept onglets de résultats : télécharge un fichier HTML autonome, imprimable en PDF depuis le navigateur (Imprimer > Enregistrer au format PDF). Détails : `CONTINUATION_IA.md` §4.

## Contenu de l'archive
- `src/` : application (`Return-v3_57.jsx` = interface ; `domain/`, `application/`, `persistence/`, `engine/`, `ui/` = couches testées).
- `recette/` : recettes navigateur (Playwright), preuves, logs et captures par sprint (`recette/sprint30/` = dernier sprint).
- `CONTINUATION_IA.md` : contexte produit, architecture, règles métier, décisions et instructions de reprise.
- `RAPPORT_SPRINT_30.md` (racine) et `recette/sprint30/RAPPORT_SPRINT_30.md` : rapport du dernier sprint ; les sprints précédents restent documentés dans `recette/sprint24b/`, `24c/`, `25/`, `26/`, `27/`, `28/`, `29/`.
- `recette/sprint30/sha256.txt` : manifeste SHA-256 des fichiers (état avant création de l'archive).

`node_modules/` et `dist/` ne sont pas livrés (régénérables).
