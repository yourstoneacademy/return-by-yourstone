# Rapport Sprint 45 — Rationalisation UX · Synthèse · Identité · Transformation PWA

Base : return-app-sprint44.zip (SHA-256 31cc54e9d7499c710ed2fc3f67bf3b467bed18bd83ce3f72283573bc7b92cdf3) + pack logo `Return_by_YourStone_PNG_Assets_Rose.zip`. Version applicative v3.57 inchangée.
Statut : **TERMINÉ AVEC RÉSERVES** — tous les critères d'acceptation sont satisfaits ; l'installation sur de vrais appareils (fenêtre standalone réelle, Android, iOS) et les navigateurs autres que Chromium n'ont pas pu être testés ici (§9). Sprint 46 non démarré.

## 1. Résumé
- **Lot A** : « Indicateurs calculés du financement » et « Récapitulatif de l'opération » supprimés de Détail & paramètres, sans résidu.
- **Lot B** : la Synthèse présente le financement du coût d'acquisition par un bloc unique : montant du coût mis en évidence, barre segmentée apport (rose YourStone) / capital emprunté (bleu), légende avec montants et pourcentages.
- **Lot C** : nom visible « Return by YourStone » (en-tête, menu latéral, visite guidée, couverture imprimée, titre de l'onglet, installation) ; le mot YourStone est un lien vers https://www.yourstoneacademy.com (nouvel onglet, sécurisé, accessible au clavier) ; logo Return rose du pack.
- **Lot D** : vraie PWA — manifest, icônes, Service Worker de pré-cache du shell, démarrage hors connexion, mise à jour explicite, bouton d'installation, instructions iOS.
- Aucun calcul financier, moteur, règle métier, structure de données ni clé de stockage modifié.

## 2. Changements UX
**Détail & paramètres** : restent Identité du bien, Acquisition, Financement (prêts, ajout / suppression, indicateurs *par prêt* des cartes de prêt). Les deux sections demandées sont retirées ; le conteneur se ferme juste après la section Financement (aucun séparateur ni bloc vide : contrôle de géométrie en navigateur). Variables locales devenues mortes (`fraisBanc`, `apportInvest`, `totalInterets`) supprimées ; aucune fonction du moteur supprimée.
**Synthèse** (ordre) : bloc de financement → mensualité de crédit, assurance comprise → affectation de l'apport (Sprint 44) → lecture de l'opération → lien vers Détail. Les anciennes cartes séparées « Montant total emprunté » et « Apport en fonds propres requis » sont désormais la légende du bloc de financement (chaque valeur n'apparaît qu'une fois). La barre de l'affectation (Sprint 44) est retirée au profit d'une liste neutre : le rose y désignait un poste de frais alors qu'il désigne l'apport dans la répartition (confusion), et une seule représentation graphique reste dans la Synthèse.
**Répartition apport / emprunt — règles** (`ui/financementRepartition.js`, module pur ; aucune formule de financement : valeurs lues dans `decompositionApport`, seules des proportions d'affichage sont calculées) :
- Sans frais bancaires : apport + capital emprunté = coût d'acquisition → répartition directe (« exacte »).
- **Avec frais bancaires** (cas courant) : le moteur donne apport + emprunt = coût d'acquisition **+ frais bancaires**. Le coût n'est donc pas partagé à l'euro entre apport et dette : la barre représente le *besoin de financement* (coût + frais bancaires) et une phrase l'indique (« Le besoin de financement inclut 3 000 € de frais bancaires, hors coût d'acquisition… »). Aucune formule n'a été inventée. **Cas signalé au PO (demande §5.4).**
- **Surfinancement** (apport brut négatif) : aucune barre ni pourcentage (« — »), note explicite, alerte existante conservée.
- Pourcentages : entiers dont la somme fait 100 ; une décimale quand une part est < 1 % ou > 99 % (0,3 % ne devient jamais « 0 % »). Sans coût ou sans prêt : état vide propre.

## 3. Changements de branding
| Emplacement | Avant | Après |
|---|---|---|
| En-tête | « Return » + « Return · v3.57 » | « Return by **YourStone** » (lien) + « v3.57 » ; logo Return rose du pack |
| Menu latéral (déplié / replié) | « Return » | « Return by **YourStone** » (lien) ; infobulle du menu replié |
| Visite guidée (accueil) | « Bienvenue dans Return » ; signature « YourStone Academy » | « Bienvenue dans Return by YourStone » ; signature cliquable |
| Couverture imprimée | pastille « SL » (ancien branding) | logo Return + « Return by YourStone » |
| `<title>`, manifest, installation | — | « Return by YourStone » (nom court « Return » dans le manifest) |
Le nom court « Return » est conservé dans les textes d'aide, onglets et glossaire. Aucun identifiant technique, clé de stockage ou nom de package renommé. Lien : `target="_blank" rel="noopener noreferrer"`, classe `.ys-brand-link` (focus clavier : contour rose 2 px, soulignement au survol) ; seuls trois emplacements de branding sont des liens (en-tête, menu, visite guidée) ; l'URL n'est définie qu'une fois (`ui/brand.jsx`).
Pack logo : seuls des fichiers Return sont intégrés (aucun asset Compass) — voir `public/icons/README.txt` : icônes 192 / 512 (`any`), Apple Touch Icon 180, favicons 16 / 32 / `.ico`, et `return-maskable-432.png` = **composition stricte** des deux couches Android adaptive du pack (le symbole y est dans la zone de sécurité de 80 % : 89–339 px sur 432) ; seul fichier déclaré `maskable`. Aucune recoloration ni retouche.

## 4. Implémentation PWA
- `public/manifest.webmanifest` : name « Return by YourStone », short_name « Return », display `standalone`, `start_url` `./?source=pwa`, scope `./`, theme_color `#FF1949`, background_color `#FFFFFF`, 3 icônes. Relié depuis `index.html` avec `theme-color`, favicons, `apple-touch-icon`, métadonnées iOS et **balise viewport** (absente auparavant : indispensable sur téléphone réel ; les recettes émulaient déjà un mobile).
- `public/sw.js` + `tools/vite-plugin-return-sw.js` (≈ 40 lignes, **aucune dépendance** : ni Workbox ni plugin PWA) : au build, la liste des 11 fichiers générés et une **révision calculée** (hachage des chemins et contenus) sont injectées dans `dist/sw.js`.
- `src/pwa/` : `pwaStore.js` (état, enregistrement, mises à jour, hors connexion, installation ; testable sans navigateur), `pwa.js` (singleton + hook), `PwaLayer.jsx` (notifications et bouton). Démarrage depuis `main.jsx`.
- Compatibilité : `npm run dev` n'enregistre **aucun** Service Worker (jamais de fichiers périmés en développement) ; `npm run build` produit `dist/sw.js` ; `npm run preview` sert la PWA localement ; Vercel : aucune modification de configuration nécessaire (fichiers servis `no-cache` / revalidés).

## 5. Stratégie Service Worker et cache
- **Cache unique** `return-shell-<révision>` : HTML, JS, CSS, icônes, favicon, manifest (installation atomique : un fichier qui échoue → l'ancienne version reste active).
- **Interceptions** : uniquement GET même origine ; navigation → shell pré-caché (même avec `?source=pwa`) ; fichier pré-caché → cache d'abord. **Jamais** interceptés : POST, autres origines (API d'IA), fichiers non listés, `sw.js`. Aucun cache dynamique, aucune écriture à l'exécution.
- **Données utilisateur** : le Service Worker n'accède ni à localStorage, ni à IndexedDB, ni aux repositories (testé par analyse du code et en navigateur : données identiques avant / après hors connexion et mise à jour). Aucune clé de stockage modifiée.
- **Activation** : suppression des seuls caches `return-shell-*` périmés, puis prise de contrôle. Aucun `skipWaiting` automatique.

## 6. Hors connexion
Après une première visite en ligne : l'application démarre sans réseau (aucun écran blanc), les études et les calculs fonctionnent, un bandeau « Hors connexion — vos études restent enregistrées sur cet appareil. L'analyse par IA nécessite une connexion. » s'affiche. **Limites** : l'analyse par IA (appel réseau) est la seule fonction indisponible ; elle affiche un message explicite au lieu d'une erreur technique. Message de première installation : « Return est prête à fonctionner hors connexion. » (7 s).

## 7. Stratégie de mise à jour
1. Le navigateur compare `sw.js` à chaque navigation ; l'application relance la vérification au retour au premier plan et toutes les heures.
2. Une nouvelle révision s'installe en arrière-plan (nouveau cache) et reste **en attente** ; l'ancienne version continue de tourner.
3. Bannière non intrusive : « Une nouvelle version de Return by YourStone est disponible. Vos études restent enregistrées sur cet appareil. [Mettre à jour] [Plus tard] ». Aucun rechargement automatique (testé : marqueur de page conservé).
4. « Plus tard » masque la bannière ; la version en attente est reproposée au rechargement suivant.
5. Clic sur « Mettre à jour » → message `SKIP_WAITING` → activation → nettoyage des anciens caches → rechargement une seule fois. Les données locales ne sont ni lues ni modifiées.

## 8. Fichiers
- **Créés** : `public/manifest.webmanifest`, `public/sw.js`, `public/favicon.ico`, `public/icons/` (6 PNG + README), `tools/vite-plugin-return-sw.js`, `src/pwa/{pwaStore.js, pwa.js, PwaLayer.jsx}`, `src/ui/{brand.jsx, financementRepartition.js}`, tests `src/pwa/__tests__/{serviceWorker,pwaStore,manifest}.test.js` et `src/ui/__tests__/sprint45.test.js`, `recette/sprint45/` (3 scripts + 17 captures), ce rapport.
- **Modifiés** : `index.html`, `vite.config.js` (plugin), `package.json` (script `test` : ajout du dossier `src/pwa/__tests__`, aucune dépendance), `src/main.jsx` (démarrage PWA), `src/Return-v3_57.jsx` (branding, Synthèse, Détail, notifications, message hors connexion, libellés FR/EN), `README.md`, `CONTINUATION_IA.md`.
- **Supprimés** : aucun fichier. (Code retiré dans `Return-v3_57.jsx` : les deux sections du Détail et trois variables devenues mortes.)
- **Non modifiés** : `src/engine`, `src/domain`, `src/application`, `src/persistence`, `src/ui` hors les deux nouveaux modules, moteur des prêts (Sprint 43), règles FAI et affectation (Sprint 44).
- Libellés orphelins (non référencés, conservés pour éviter tout nettoyage hors périmètre) : `tabbien.section_indicateurs_fin`, `section_recap`, `recap_*`, `label_taux_apport`, `label_total_interets`, `apport_formule`, `label_prix_hors_mobilier`, `hint_prix_net_vendeur`.

## 9. Tests
- **Suite globale `npm test` : 1323 / 1323 réussis, 0 échec, 0 ignoré** (1278 + 45 nouveaux : SW 11, store PWA 13, manifest / icônes / isolation 7, UX et marque 14). **Build de production : réussi** (11 fichiers pré-cachés, révision calculée, reproductible).
- Tests existants **adaptés** (« ADAPTATION JUSTIFIÉE (Sprint 45) », aucun supprimé sans remplacement) : `sprint41` (Tests 4, 6, 8), `sprint42` (cohérence : le calcul local du total des intérêts n'existe plus), `sprint44` (ordre des indicateurs), `sprint32` (récapitulatif supprimé), `sprintCorrectifPlusValue` (idem). Tous sont des conséquences directes des deux suppressions et du nouveau bloc de financement.
- **Service Worker** : exécution du vrai `sw.js` dans un bac à sable avec faux CacheStorage — installation atomique, pas de `skipWaiting` automatique, activation (anciens caches supprimés, autres intacts), messages, navigation et ressources servies hors réseau, jamais d'interception des POST / autres origines / fichiers inconnus, réponse 503 explicite avant pré-cache.
- **Recette navigateur (Chromium réel, build de production servi en `http://127.0.0.1`) : 32 / 32** — aucun SW en dev ; première installation ; manifest (200, champs, lien, icônes 192 / 512 / 432 chargées et tailles exactes) ; **Chromium : aucune erreur d'installabilité** (CDP `Page.getInstallabilityErrors`) ; SW actif, scope racine, page contrôlée ; cache = exactement la liste pré-cachée ; **hors connexion** : shell, étude, `start_url`, bandeau, requêtes non cachées en échec normal, données identiques, message IA ; retour en ligne ; **mise à jour** : détection, bannière, aucun rechargement forcé, « Plus tard », rappel après rechargement, application → nouvelle version (v3.58-recette), ancien cache supprimé, données intactes ; iOS (instructions Safari, Échap) ; navigateur sans prompt natif (explication) ; standalone **simulé** ; 0 erreur console (hors les deux requêtes d'échec provoquées volontairement).
- **Recette UX / marque / non-régression (Chromium, vs archive Sprint 44) : 115 / 115** — Détail = ancien Détail amputé des deux sections (texte, cartes de prêt et valeurs des champs identiques ; 5 configurations, Projection et Rétrospectif) ; aucun espace résiduel ; Synthèse : montants et affectation identiques au Sprint 44, pourcentages 6 / 94, 9 / 91, 0,3 / 99,7, 0 / 100, barre proportionnelle aux parts (largeurs mesurées), note « frais bancaires » seulement quand elle existe, surfinancement sans barre trompeuse, état sans prêt ; responsive desktop / tablette 820 px / mobile 390 px sans débordement ; liens YourStone (URL, nouvel onglet, rel, Tab + focus visible, Entrée) ; titre ; logo 192 px ; **9 autres onglets identiques au Sprint 44** (Projection et Rétrospectif) ; parcours création → saisie → modification → rechargement → **suppression** d'une étude.
- **Non exécutés / non réalisables dans cet environnement** : installation sur un vrai appareil (Chrome / Edge ordinateur, Android, iPhone / iPad) et fenêtre standalone réelle (le mode standalone n'a été que simulé et l'installabilité vérifiée par les critères Chromium) ; Safari / WebKit et Firefox ; déploiement HTTPS réel sur Vercel ; audit Lighthouse ; comportement après fermeture / redémarrage du navigateur. Guide de recette manuelle : §11.
- **Échoués** : aucun test à la livraison. En cours de sprint, 3 écarts de *recette* (non du code) ont été corrigés : comparaison incluant l'en-tête de marque, session CDP perturbant l'émulation hors connexion, séparation des erreurs de console provoquées volontairement.

## 10. Limites et risques connus
1. **iOS / iPadOS** : pas de prompt natif (instructions Safari fournies) ; le stockage d'une application ajoutée à l'écran d'accueil est séparé de celui de Safari → les études créées dans Safari ne sont pas visibles dans l'icône installée ; iOS peut purger le stockage de sites peu utilisés. Aucune demande de stockage persistant (`navigator.storage.persist`) n'a été ajoutée (hors périmètre). La sauvegarde / export reste la protection des études.
2. Le cache PWA n'est **pas** une persistance : il ne contient que le shell. La première ouverture hors connexion exige une visite en ligne préalable.
3. L'analyse par IA appelle `api.anthropic.com` directement depuis le navigateur (existant, inchangé) : indisponible hors connexion et jamais mise en cache.
4. Chromium ne propose pas toujours le prompt d'installation (critères d'engagement) : le bouton « Installer l'application » affiche alors une explication.
5. `return-maskable-432.png` est un fichier **dérivé** (composition des couches adaptive du pack) : à remplacer par un fichier maskable fourni par le design si disponible.
6. La balise `viewport` ajoutée change le rendu sur téléphone réel (comportement attendu d'une application responsive) : à valider visuellement sur appareils.
7. Un changement de `sw.js` est vérifié par le navigateur toutes les 24 h au minimum ; l'application force une vérification au retour au premier plan et toutes les heures.

## 11. Instructions
**Lancement local** : `npm ci` ; développement `npm run dev` (http://localhost:5173, sans Service Worker) ; PWA : `npm run build && npm run preview` (http://localhost:4173).
**Installation desktop (Chrome / Edge)** : ouvrir l'application déployée en HTTPS (ou `localhost`), bouton « Installer l'application » du menu latéral ou icône d'installation de la barre d'adresse ; l'application s'ouvre dans sa propre fenêtre avec l'icône rose.
**Android (Chrome)** : menu › « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
**iPhone / iPad (Safari)** : Partager › « Sur l'écran d'accueil ».
**Recette manuelle à réaliser** : (1) installer sur chaque plateforme, vérifier nom « Return » sous l'icône et lancement sans barre d'adresse ; (2) couper le réseau, relancer : l'application s'ouvre, une étude est modifiable ; (3) déployer une nouvelle version, rouvrir : bannière → « Mettre à jour » → nouvelle version, études intactes ; (4) iOS : vérifier l'icône (180 px) et la séparation du stockage Safari / icône.
**Déploiement HTTPS** : aucun changement requis sur Vercel (HTTPS natif, `dist/` publié tel quel). Hébergeur différent : servir `index.html`, `sw.js` et `manifest.webmanifest` sans cache long, HTTPS obligatoire, `Content-Type: application/manifest+json` pour le manifest.

## 12. Points à arbitrer par le Product Owner
1. **Indicateurs supprimés sans équivalent dans la Synthèse** : Total intérêts, Taux d'apport, Frais bancaires (le montant reste visible dans la légende de l'affectation et la note de financement), Résultat financier, Apport à l'exploitation / Apport à l'investissement du récapitulatif. À réintroduire dans la Synthèse si jugés nécessaires.
2. **Indicateurs par prêt** (cartes de prêt : mensualités, coûts, TEG « Taux effectif estimé du financement ») conservés dans Détail & paramètres car non nommés dans les suppressions ; à retirer aussi si la rationalisation doit être totale.
3. Répartition avec frais bancaires : base = coût d'acquisition + frais bancaires (identité du moteur) plutôt que le seul coût (§2).
