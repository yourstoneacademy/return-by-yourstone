# RAPPORT — SPRINT 32
## Correction du traitement de l'investissement initial et des flux de l'An.0 (Projection)

**Statut recommandé : TERMINÉ AVEC RÉSERVES** (la validation appartient au fondateur).
**Base** : archive livrée au Sprint 30 (aucune trace du Sprint 31, échoué). `src/` conforme au manifeste SHA-256 du Sprint 30.

## 1. Arbitrage STOP (spécification §11)
Conflit réel détecté avant codage : la spécification §3 (CAF An.0 = résultat net An.0) contredit la décision du Sprint 25 (CAF An.0 = CAF cumulée An.0 = − apport) et le critère §9 « années 1 à N inchangées » (la CAF cumulée prolonge l'An.0).
**Décision du fondateur : appliquer §3 tel quel.** Effet mesuré sur l'exemple §5 : CAF cumulée de toutes les années +20 000 €, point mort 109 → 74 mois (An.10 → An.7).

## 2. Ce qui a été fait
- `engine/apport.js` : `detailInvestissementAn0(bien)` = **source unique** des trois postes (charges d'exploitation, frais bancaires, investissement).
- `engine/computeSimulation.js` : An.0 alimenté par la chaîne comptable commune ; IS extrait en `calculIs` (même barème pour l'An.0 et les années d'exploitation, extraction à l'identique) ; clés additives `frais_banc`, `investissement`. `ftdi`, `capital_rembourse`, `crd` An.0 inchangés.
- `Return-v3_57.jsx` : Bien → Acquisition (charges d'exploitation) et Récapitulatif (apport, charges, résultat financier, investissement ; Projection uniquement) ; Flux → ligne « Flux d'investissement » = `investissement` en An.0 (libellé conservé). Aucun calcul local.
- Rétrospectif : **non modifié** (aucune clé `investissement`, écrans identiques).

## 3. Résultat sur l'exemple de référence (§5), relevé dans l'application
| Écran | Valeur An.0 |
|---|---:|
| Bien → Acquisition / Récapitulatif — charges d'exploitation | 28 000 € |
| Récapitulatif — résultat financier (frais bancaires) | 3 000 € |
| Récapitulatif — apport / investissement | 51 000 € / 20 000 € |
| Performance — charges / résultat financier / RCAI / IS / résultat net / CAF | −28 000 / −3 000 / −31 000 / 0 / −31 000 / −31 000 |
| Flux — ligne « Flux d'investissement » | 20 000 |
| Flux — FTDi An.0 (= CAF − investissement) | −51 000 |

## 4. Fichiers modifiés
Code : `src/engine/apport.js`, `src/engine/index.js`, `src/engine/computeSimulation.js`, `src/Return-v3_57.jsx`.
Tests : `src/engine/__tests__/sprint32.test.js` (nouveau, 17 tests, cas 1 à 10 du plan), `nonRegressionN7.test.js`, `sprint25.test.js`, `src/ui/__tests__/synthesePromptRetro.test.js` (adaptations justifiées) ; fixtures `referenceSprint32.json`, `prompts-sprint32.json` (références historiques conservées).
Docs : `CONTINUATION_IA.md`, `README.md`, ce rapport.

## 5. Tests exécutés
- Base avant modification : 1063/1063 après `npm ci` (voir écart 1).
- Après : **1094/1094**, build code 0.
- Non-régression années 1 à N : sur les 14 cas de référence, seules les clés An.0 attendues et la CAF cumulée (décalage constant = variation de la CAF An.0) diffèrent de la référence Sprint 25 ; FTDi, FTDi cumulé, VAN, TRI identiques.
- Contrôle navigateur ponctuel (Chromium, exemple §5) : Bien, Performance, Flux en Projection ; Bien en Rétrospectif (aucun nouveau poste).

## 6. Écarts et réserves
1. **Environnement** : `node_modules` de l'archive installé sous Windows (esbuild `win32`) → 3 fichiers de tests en échec et 1006 tests au lieu de 1063. Corrigé par `npm ci`, sans lien avec le code.
2. **Tests adaptés (décision Sprint 25 dépassée)** : 4 tests Sprint 25, 14 cas N7 + 1 test de clés additives, 1 invariance de prompt (ligne « CAF cumulée » −105 151 € → 14 849 €, seule ligne modifiée). Chaque adaptation est commentée.
3. **Point mort** : mesure désormais la récupération des charges/frais d'acquisition uniquement ; sans aucune charge ni frais en An.0, il est « déjà atteint ».
4. **Asymétrie Projection / Rétrospectif** en An.0 (agence comptée en Projection, pas en Rétrospectif) — préexistante pour le Rétrospectif, hors périmètre.
5. **Déficit d'An.0 non reportable** : l'IS des années suivantes l'ignore (aucune règle fiscale ajoutée, conformément à §3).
6. **Ligne « Flux d'investissement »** : positive en An.0 (20 000), négative ensuite (capital remboursé) — convention provisoire de §4, à reprendre dans la refonte du tableau des flux.
7. **Mobilier** : inclus dans l'investissement affecté au bien (non-charge) ; la somme des trois affectations retrouve l'apport.
8. **Référentiel YourStone v5 non fourni** : conformité vérifiée contre `CONTINUATION_IA.md`.
9. Recette navigateur Playwright complète non rejouée.

## 7. Hors périmètre — documenté, non implémenté
Refonte du tableau des flux (point de vue financier, libellés, classement exploitation/investissement/financement), reprise du déficit, alignement Rétrospectif, `valeur_nette_revente` An.0.
