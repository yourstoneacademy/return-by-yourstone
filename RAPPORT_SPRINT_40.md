# Rapport Sprint 40 — Refonte de l'onglet Synthèse : enrichissement net de l'investissement

Base : return-app-sprint39.zip (SHA-256 34ad88b6ea3a319091e5f20ba4badae7fcdb57e63a99d53afe45f9ccff68e5e6), version v3.57 inchangée.
Statut recommandé : **TERMINÉ AVEC RÉSERVES** (recette manuelle du fondateur non effectuée ; voir §5). Sprint 41 non démarré.

## 1. Modifications
- Onglet **Synthèse** (id `synthese_resultats`, distinct de « Synthèse IA ») : un unique tableau de 5 lignes, dans l'ordre : CAF cumulée · Plus-value latente cumulée · **Enrichissement brut cumulé** · Impôt lié à la revente · **Enrichissement net généré**.
- Supprimés de cet onglet : sélecteur d'année, graphique de point mort, tableau « Enrichissement patrimonial net » (EPN). Aucun KPI ajouté.
- Valeurs **lues, jamais recalculées** : CAF cumulée = `cafCumul` du moteur ; plus-value latente cumulée et impôt de revente = mêmes valeurs que Plus-value → Détail comptable (helper unique `construireTableauxPlusValue`, même règle fiscale). Brut = CAF + PV ; net = brut − impôt (module pur `src/ui/syntheseEnrichissement.js`).
- Horizon : dernière année de l'étude, identique pour les trois valeurs, affiché sous le titre.
- Présentation : composants et styles existants ; montants à droite, `fmt.eur` ; brut = ligne de total sur fond clair ; net = ligne sombre, police plus grande, vert/rose selon le signe ; conteneur à défilement horizontal si écran étroit.
- Valeur absente : « — », jamais 0 ; le net est alors « — ».
- Libellés FR/EN : clés `sr.*` remplacées.

## 2. Fichiers
- Créés : `src/ui/syntheseEnrichissement.js`, `src/ui/__tests__/sprint40.test.js`, `recette/sprint40/recette40.py` (+ captures), ce rapport.
- Modifiés : `src/Return-v3_57.jsx` (import, clés `sr.*`, composant `TabSyntheseResultats`), `CONTINUATION_IA.md`.
- Tests existants adaptés (commentaire « ADAPTATION JUSTIFIÉE (Sprint 40) », aucune valeur financière modifiée) : `sprint28AnneeAnalysee`, `sprint34` (Tests 5, 11, 14, 15), `sprint35` (Tests 17-19), `sprintCorrectifPlusValue` (1 test).
- **Non modifiés** : `src/engine`, `domain`, `application`, `persistence`, `plusValueTableaux.js`, `plusValueLignes.js`, `paybackCourbe.js`, `performanceSynthese.js`, autres onglets.

## 3. Tests
- `npm test` : **1239 / 1239** (1231 + 8 nouveaux) ; `npm run build` : OK (avertissement de taille de chunk préexistant).
- Cas de contrôle §7 : 32 000 + 85 000 = **117 000** ; 117 000 − 12 000 = **105 000**.
- Navigateur réel (Chromium, `recette/sprint40/recette40.py`) : **29/29** — Projection (desktop, mobile 390 px, tablette 820 px) et Rétrospectif : 5 lignes/ordre, aucun graphique/sélecteur, brut et net exacts à l'écran, PV cumulée et impôt identiques à la dernière colonne du Détail comptable Plus-value, aucun débordement horizontal, 0 erreur console. Captures : `recette/sprint40/captures/`.

## 4. Confirmation
Aucune règle métier ni aucun moteur de calcul n'a été modifié.

## 5. Réserves
1. `TableauEnrichissementPatrimonial` et les clés `pv.t2_*` ne sont plus utilisés (code mort conservé pour ne pas élargir le périmètre) : nettoyage à prévoir.
2. L'export HTML de l'onglet Synthèse n'a pas été rejoué après la refonte.
3. Le texte de périmètre du bandeau de charges (`chargesSignal.perimetre.synthese_resultats`) mentionne encore le point mort (non modifié).
4. Recette manuelle, impression PDF, Safari/Firefox, appareils réels : non effectués.
