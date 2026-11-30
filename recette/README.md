# Recette navigateur — Sprint 16 (optionnelle, hors `npm test`)

Ces scripts rejouent la recette R1–R8 dans un vrai navigateur (Chromium headless, Playwright pour Python).
Ils ne font PAS partie de la chaîne de build ni de `npm test` et n'ajoutent AUCUNE dépendance au projet
(`package.json` est inchangé). Les résultats du dernier passage sont dans `resultat-recette-sprint16.txt/.json`
et les captures dans `captures/`.

## Prérequis (hors projet)
    pip install playwright && playwright install chromium

## Exécution
1. Projet courant :        `npm install && npx vite --port 5173 --host 127.0.0.1`
2. Référence Sprint 15 :   décompresser le ZIP du Sprint 15 dans un autre dossier (avec son propre
   `node_modules`), puis `npx vite --port 5190 --host 127.0.0.1`.
   (Sert à prouver que les résultats affichés sont identiques : comparaison de texte avec le bandeau retiré.)
3. `python3 recette16.py`  → affiche PASS/FAIL par contrôle, la console navigateur par session, et écrit
   `recette16_result.json`.

Les ports sont définis en tête de `lib2.py` (`NEW`, `REF`). La capture `AUDIT_etat_initial_perf_sans_signal.png`
montre l'état de départ (aucun signal sur les vues de résultats avant le Sprint 16).

## Limites connues
- Recette automatisée : pas de test manuel humain, pas de test multi-navigateurs, pas de lecteur d'écran réel.
- Le badge temporaire « v3.57 — NOUVEAU » (auto-masqué) est neutralisé dans la comparaison de texte.

---

# Recette navigateur — Sprint 17 (Synthèse IA)

`recette17.py` (69 contrôles) rejoue la Synthèse IA dans un vrai navigateur. **La requête vers api.anthropic.com est
INTERCEPTÉE et reçoit une réponse simulée déterministe : aucun appel réseau réel, aucune qualité de modèle testée.**
Le script capture le prompt exact envoyé, vérifie le mode / la complétude / les postes, compare le texte des vues et
les chiffres du prompt à la référence Sprint 16, teste les erreurs du fournisseur (500, 401, réseau), l'interface en
anglais et le mobile.

Exécution : comme pour le Sprint 16, mais la RÉFÉRENCE (port 5190) est le ZIP du **Sprint 16** (pas du Sprint 15) :
    python3 recette17.py
Résultats du dernier passage : `resultat-recette-sprint17.txt/.json`. Pièces justificatives : `prompts-sprint17/`
(prompts réellement envoyés AVANT et APRÈS le Sprint 17 pour quatre cas) et `captures/B1_*`, `captures/B9_*`.
`lib2.py` : `Sess` positionne la langue via la clé `ys-locale` (utilisée par B8).

---

# Recette navigateur — Sprint 18 (complétude du Rétrospectif)

`recette18.py` (112 contrôles, R1 à R10) rejoue le mode Rétrospectif dans un vrai navigateur avec des études dont les
clés d'année sont des INDEX d'exploitation (1, 2, 3…), comme le fait l'application (`RETRO_REEL` dans `lib2.py`).
Les fixtures des Sprints 16 et 17 utilisaient des années civiles comme clés : elles n'étaient pas représentatives.
**Le fournisseur IA est simulé (requête interceptée, réponse déterministe) : aucun appel réseau réel.**

Exécution : la RÉFÉRENCE (port 5190) est le ZIP du **Sprint 17** ; le projet courant tourne sur le port 5173 (voir
`lib2.py`, `NEWP`/`REFP` dans `recette18.py`). Prérequis hors projet : `pip install playwright && playwright install chromium`.

Pièces : `resultat-recette-sprint18.txt/.json`, `captures/R1_*, R3_*, R4_*, R8_*, R9_*`, `prompts-sprint18/` (prompts
réellement envoyés), `audit-sprint18/p1..p4.mjs` (sondes Node de l'audit, rejouables : `node recette/audit-sprint18/p1.mjs`).
Un délai de 4,5 s après l'ouverture précède chaque génération de synthèse : un recalcul unique ~3 s après le chargement
efface une synthèse générée trop tôt (comportement préexistant, identique sur les Sprints 16 et 17).

---

# Recette navigateur — Sprint 19 (IS Rétrospectif)

`recette19.py` (70 contrôles) vérifie dans un vrai navigateur (Chromium headless, Playwright pour Python) l'interprétation
unique de l'IS : statut affiché par la prévisualisation (estimé / saisi), cohérence avec la vue Performance pour un IS à zéro,
blocage du calcul avec message et état « Calcul impossible » sur les six vues de résultats pour une valeur invalide
(`abc`, `-50`, `null`, `12abc`), absence de bouton de synthèse IA, données saisies non modifiées, déblocage après correction,
Projection non concernée, et non-régression (textes des vues identiques à la livraison du Sprint 18 pour des IS valides).
Aucun appel réseau réel (aucune synthèse n'est générée). Les erreurs console relevées sont l'avertissement React
« Functions are not valid as a React child », présent à l'identique dans la livraison du Sprint 18.

Exécution : `npx vite --port 5173 --host 127.0.0.1` (projet courant) et, pour R6, la livraison du Sprint 18 sur le port 5190 ;
puis `python3 recette19.py`. Résultats : `resultat-recette-sprint19.txt/.json`.

---

# Recette navigateur — Sprint 20 (propagation de l'état « Calcul impossible »)

`recette20.py` (51 contrôles, Chromium headless / Playwright pour Python) : Bureau (avis d'exclusion + nombre de biens, agrégats
« Indisponible » si tous les biens sont bloqués), carte du Portefeuille, comparaison multi-biens (bien bloqué signalé, biens valides
consultables, ouverture de l'étude), six vues de résultats (années et valeurs d'IS fautives, bouton de correction), synthèse IA
(indisponibilité explicite, aucune requête réseau externe), bouton PDF réellement désactivé, correction sans rechargement (PDF de
nouveau ouvrable), étude avec capital remboursé (vue à prototype), interface en anglais, mobile 390 px, Projection, et
non-régression (textes identiques à la livraison du Sprint 19 pour des études et un portefeuille valides).

Exécution : `npx vite --port 5173 --host 127.0.0.1` (projet courant) et, pour la non-régression, la livraison Sprint 19 sur le port 5190 ;
puis `python3 recette20.py`. Résultats : `resultat-recette-sprint20.txt/.json`. Captures : `captures/sprint20-*.png`.


---

# Recette responsive — Sprint 21 (débordement horizontal mobile)

`recette21.py` (102 contrôles, Chromium headless / Playwright pour Python, un viewport CSS par exécution : 320, 390, 768, 1365 px) : absence de
débordement horizontal global sur 15 écrans et états (Bureau, Portefeuille, Comparaison, 7 onglets d'étude valide, étude bloquée, Projection, étude
sans année, tableau de bord vide), accessibilité dans l'écran des actions essentielles (menu ☰, sauvegarde, alertes, PDF, « Créer le rétrospectif »,
« Corriger l'IS », message d'erreur du champ IS), ouverture de l'export PDF, navigation du tableau de bord au menu mobile. Témoin négatif : la même recette
sur la livraison du Sprint 20 échoue (5/26 à 320 px, 6/26 à 390 px).
`mesure_debordement21.py` : mesure de `scrollWidth` et identification des éléments hors écran, captures. Résultats : `resultat-recette-sprint21.txt/.json`.
Captures avant/après : `captures-sprint21/` (voir son `README.md`).
Exécution : `npx vite --port 5173 --host 127.0.0.1` ; `PYTHONPATH=recette python3 recette21.py 5173` (tous les viewports ; pour l'exécution en parallèle, un viewport par processus).

---

# Recette — Sprint 22 (finition UX mobile : bande des années, carte « Démarrage guidé », barre supérieure)

`recette22.py` (178 contrôles, Chromium headless / Playwright pour Python, FR et EN, 320, 360, 390, 768 et 1365 px ; un viewport par exécution) :
Comptabilité — aucun débordement global, « + année » ne recouvre pas la bande, toutes les pastilles d'années atteignables et sélectionnables (souris, toucher, clavier sur ‹ ›), ajout d'une année par clavier ;
Projection — aucun débordement global, carte « Démarrage guidé » contenue (aucun élément au-delà de son bord), « Réduire »/« Collapse » visible et fonctionnel (souris, toucher, clavier), colonnes de la grille (1 / 2 / 4), action d'une étape.
Témoin négatif : sur la version de départ, la recette échoue (16 échecs sur 42 à 360 et 390 px, 5 sur 36 à 768 px, arrêt à 320 px) ; desktop identique avant/après (34/34 des deux côtés).
`mesure22.py` : mesures et captures (avant/après). Résultats : `resultat-recette-sprint22.txt/.json`. Captures : `captures-sprint22/` (voir son `README.md`).
Les recettes des Sprints 20 (51/51) et 21 (102/102) ont été rejouées sur la version corrigée (`resultat-recette-sprint20-rejoue-sur-sprint22.*`, `resultat-recette-sprint21-rejoue-sur-sprint22.txt`).
Exécution : `npx vite --port 5193 --host 127.0.0.1` ; `PYTHONPATH=recette python3 recette22.py 5193 [largeur…]`. Attention : deux serveurs Vite ne doivent pas partager le même dossier `node_modules` (cache de dépendances partagé → faux « Invalid hook call »).
