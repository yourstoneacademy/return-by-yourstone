# Rapport Sprint 43 — Fiabilisation du moteur de crédit à taux 0 %

Base : return-app-sprint42.zip (SHA-256 c5b5ec20bf697aa26342b89ca987851f7ddc3a4e46f60b3d591cb90719b485a3), version v3.57 inchangée.
Statut recommandé : **TECHNIQUEMENT TERMINÉ** (réserves et points d'arbitrage listés §6). Sprint 44 non démarré. Décision d'acceptation : Product Owner.

## 1. Explication technique de la correction
Cause racine : `buildAmortissement` retournait un échéancier vide dès que `!tauxAnnuel` (le 0 était confondu avec un taux absent), et trois appelants du moteur convertissaient tous un taux absent en 0 via `parseNum(...)/100`. Un prêt à 0 % n'avait donc ni remboursement de capital, ni CRD, ni annuité, ni DSCR dans les résultats de projection.
- **Nouveau module `engine/mensualitePret.js`** : `tauxSaisi(brut)` (« 0 » → 0 ; champ vide ou non numérique → `null`) et `mensualiteCapital` (introduits au Sprint 42 côté UI, remontés dans le moteur ; l'UI les ré-exporte). Une seule formule pour l'échéancier, la carte de prêt, le total des intérêts et la Synthèse.
- **`buildAmortissement`** : taux absent (`null`/`undefined`/`NaN`), capital ou durée absents → `[]` (comme avant) ; **taux 0 → échéancier linéaire** (mensualité = capital ÷ n, intérêts nuls, CRD décroissant jusqu'à 0) ; taux ≠ 0 → même formule, même boucle mensuelle, mêmes conventions d'années et d'arrêt (aucune ligne de la boucle modifiée).
- **Appelants** (`computeSimulation` ×2, `computeAllYears` ×1) : `tauxSaisi(p.taux_emprunt)` à la place de `parseNum(...)/100`, pour ne pas transformer un taux absent en 0 %.
- **ADI** : règle inchangée (taux ADI × CRD de début d'année). `crdDebutParAnnee` lit maintenant l'échéancier réel d'un prêt à 0 % ; son repli linéaire historique est conservé pour le seul cas « taux absent » (ADI inchangée dans ce cas). L'ADI n'influence jamais l'amortissement du capital.
- **`detectAnomalies`** : la règle « Prêt n : taux d'intérêt manquant » ne se déclenche plus pour un 0 % saisi explicitement, mais toujours pour un taux absent ou non numérique. Libellés inchangés. *Décision de cohérence (voir §6, point 1) : sans elle, un 0 % désormais valide restait signalé en erreur.*
- Flux, CAF, FTDi, cash-flow, DSCR : aucune formule modifiée ; ils se corrigent par les données d'amortissement qu'ils lisent déjà (aucune double comptabilisation).

## 2. Fichiers
- **Créé** : `src/engine/mensualitePret.js`.
- **Modifiés (code)** : `src/engine/buildAmortissement.js`, `computeSimulation.js`, `computeAllYears.js`, `detectAnomalies.js`, `adiCrd.js` (commentaire uniquement), `src/ui/bienFinancementSynthese.js` (ré-export), `CONTINUATION_IA.md`.
- **Non modifiés** : `Return-v3_57.jsx` (aucun écran, libellé ni composant), `calcTRI`, `impotRevente`, `amortissements`, `deficitsReportables`, `coutAcquisition`, `apport`, domaine, application, persistance, package.json.
- **Tests créés** : `src/engine/__tests__/sprint43TauxZero.test.js` (12 tests), `fixtures/scenariosSprint43.js`, `fixtures/reference_sprint42.json` (sorties du moteur Sprint 42 sur 11 scénarios, générées AVANT correctif), `recette/sprint43/` (script + captures).
- **Tests existants adaptés (« ADAPTATION JUSTIFIÉE (Sprint 43) »)** : `engine/__tests__/buildAmortissement.test.js` (le 0 % n'est plus un paramètre manquant ; taux absent testé à part), `ui/__tests__/sprint41.test.js` Test 1 (la formule est lue dans le moteur), `ui/__tests__/sprint42.test.js` « Périmètre » (le moteur est désormais concerné).

## 3. Résultats des tests
- **Réussis** : suite globale `npm test` **1266 / 1266** (1254 + 12 nouveaux) ; `npm run build` OK ; recette navigateur réel **41 / 41** (Chromium ; archive Sprint 42 servie en parallèle pour la comparaison avant/après ; Projection et Rétrospectif).
- **Échoués** : aucun. **Bloqués / non exécutés** : recette manuelle du fondateur, impression PDF, Safari/Firefox, appareils réels.
- **Test 1 (référence 40 000 € / 10 ans / 0 % / ADI 0)** : mensualité 333,33 € ; intérêts 0 ; capital 4 000 €/an ; CRD An.0→An.10 = 40 000, 36 000, 32 000, 28 000, 24 000, 20 000, 16 000, 12 000, 8 000, 4 000, 0 ; capital remboursé 40 000 € ; intérêts cumulés 0. Vérifié au niveau de l'échéancier, de la projection et **à l'écran (Flux de trésorerie → Détail comptable)**. Convention d'arrondi existante : écarts de l'ordre de 1e-11 € (ex. CRD An.1 = 35 999,99999999997), comme pour les taux positifs.
- **Cohérence globale** : un prêt à 0 % donne les mêmes résultats qu'un prêt à 1e-9 % sur tous les champs de la projection (écart max 0,003 €).
- **Test 2 (0 % + ADI 0,3 %)** : capital, CRD et remboursement identiques avec ou sans ADI ; ADI An.1 = 120 €, An.2 = 108 € ; ADI cumulée 660 € ; annuité écran 4 120 €, 4 108 €, 4 096 € ; ADI nulle après l'échéance ; l'ADI n'apparaît jamais dans les intérêts.
- **Test 3 (taux positifs)** : sorties du moteur **identiques au caractère près** à celles du moteur Sprint 42 (projection et rétrospectif, 11 scénarios : 3,5 % avec ADI et frais, deux prêts, taux négatif, etc.) ; à l'écran, 7 onglets + Flux (synthèse et détail) + alertes identiques avant/après, en Projection et en Rétrospectif.
- **Test 4 (3,5 % + 0 %)** : capital remboursé, annuité et CRD agrégés = somme des deux prêts ; intérêts = ceux du prêt à taux positif seul ; à l'écran, annuité agrégée = Sprint 42 − 4 000 € pendant 10 ans, CRD agrégé = Sprint 42 + CRD du prêt à 0 %.
- **Test 5 (Projection / Rétrospectif)** : même échéancier dans les deux modes (annuité théorique 4 000 €). **Particularité existante, non modifiée** : en Rétrospectif, intérêts, capital remboursé et CRD affichés viennent des montants saisis par l'utilisateur (comme pour tout prêt) ; seule l'annuité théorique (et donc le DSCR) lit l'échéancier.
- **Test 6** : première/dernière année, durées de 1 à 30 ans, durée non entière (même convention que les taux positifs), aucune ligne après l'échéance, CRD jamais négatif, remboursements nuls après la durée (An.11+).
- **Test 7** : taux vide ou non numérique ≠ 0 % (aucun échéancier, résultats identiques à l'archive Sprint 42, alerte « taux manquant » conservée) ; capital/durée absents ou nuls inchangés ; jamais NaN/Infinity ; saisie en direct 3,5 % → 0 → vide vérifiée dans l'interface.
- **Avant / après visible (Flux de trésorerie, An.1, prêt 40 000 €/10 ans/0 %)** : FTDI 4 788 € → 788 € ; cash-flow mensuel 399 € → 66 € ; DSCR « — » → 1,20x ; alerte « 1 erreur » → « Données OK ». Captures : `recette/sprint43/captures/` — `flux_synthese_avant_taux_zero`, `flux_synthese_apres_taux_zero`, `flux_detail_apres_taux_zero`, `flux_detail_retro_taux_zero`.

## 4. Non-régression
Aucun changement : prêts à taux positifs (identité bit à bit), fiscalité, CAF, TRI, ENP/EPN/VNR, plus-value, amortissement comptable, autres onglets, structure et persistance des données, libellés. Aucune règle de calcul propre aux indicateurs n'a été touchée.

## 5. Confirmation
Aucune autre règle métier n'a été modifiée volontairement. Seules les données d'amortissement d'un prêt à taux 0 % ont changé (et leurs conséquences directes : annuité, FTDi, cash-flow, DSCR, CRD en Projection, alerte « taux manquant »).

## 6. Points d'arbitrage, anomalies documentées (non corrigées) et réserves
1. **Arbitrage PO — règle d'alerte.** J'ai modifié la condition de « taux d'intérêt manquant » (0 % explicite non signalé) car elle traitait le 0 % comme une donnée absente, ce que l'énoncé interdit. Si le PO la juge hors périmètre, la rétablir = une ligne dans `detectAnomalies.js`. Le message affiché pour un taux réellement absent contient toujours la phrase « Un taux à 0 % fausse tous les calculs… », désormais trompeuse : libellé non modifié (règle du sprint), à reformuler dans un sprint dédié.
2. **Rétrospectif** : CRD, intérêts et capital remboursé proviennent des saisies (conception existante, identique pour les prêts à taux positifs) ; je ne l'ai pas modifié. Un prêt à 0 % n'y affecte donc que l'annuité théorique et le DSCR.
3. **TEG** d'un prêt à 0 % sans ADI mais avec frais : « — » (le calcul itératif ne converge pas vers un taux positif) ; non modifié.
4. **Total des intérêts avec un prêt dont le taux est vide** : ce prêt retranche encore son capital (comportement antérieur conservé volontairement, cas « taux absent »).
5. Ces constats ne sont pas des régressions et n'ont pas été corrigés.
