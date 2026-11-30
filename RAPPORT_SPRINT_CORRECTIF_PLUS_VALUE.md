# RAPPORT — Sprint correctif Plus-value (Return by YourStone)

Brief : « Sprint correctif — Correction des calculs de Plus-value, refonte des tableaux d'enrichissement et harmonisation minimale des nomenclatures » (ChatGPT), plus trois arbitrages du fondateur en cours de sprint (voir §3).
Statut recommandé : **TERMINÉ AVEC RÉSERVES** (§12). La validation du sprint relève du fondateur. **Le sprint suivant n'a pas été démarré.**

## 1. Sprint exécuté / état initial vérifié
- Base : `return-app-sprint32.zip` (livraison du Sprint 32 ; le Sprint 31 a été sauté par décision du fondateur).
- Vérifié avant toute modification : extraction propre, `npm ci`, **1094/1094 tests**, build OK. Le `node_modules` de l'archive d'origine (Windows) n'a pas été utilisé.
- Référentiel YourStone v5 : **non disponible dans l'environnement, donc NON vérifié** (réserve acceptée par le fondateur). Contrôle effectué sur `CONTINUATION_IA.md` et le Standard v8.5.

## 2. Arrêt STOP préalable (règle de contradiction)
Le §5 du brief (ENP = VNR − impôt ; EPN = ENP + CAF cumulée) ne déduisait aucun apport : sur l'exemple de référence l'EPN An.0 aurait valu −11 000 € alors que l'investisseur est à −31 000 € (écart = apport à l'investissement). Arrêt avant code ; arbitrage du fondateur reçu (§3).

## 3. Décisions du fondateur appliquées
1. **EPN = ENP + CAF cumulée − Apport à l'investissement** (déduit **une seule fois** ; « Financement du bien » est un libellé descriptif, pas une seconde valeur). Les 90 000 € / 112 000 € du §6 sont des sous-totaux.
2. **VNR An.0 Rétrospectif = valeur vénale − CRD** (plus l'apport total).
3. **Valeur vénale Rétrospectif années 1…N** = valeur vénale d'acquisition × (1 + t)^n (même logique que la Projection).
4. Nomenclature minimale (5 libellés validés).

## 4. Corrections
- **Bug 1** — plus-value latente An.0 = valeur vénale − prix d'achat, dans les deux moteurs (`computeSimulation.js`, `computeAllYears.js`).
- **Bug 2** — source unique `apportInvestissement(bien, isSimulation)` (`engine/apport.js`), lue par la carte du Récapitulatif de Bien & Financement, par l'onglet Plus-value et par le prompt de synthèse. Projection : `detailInvestissementAn0(bien).investissement` (20 000 € sur l'exemple). Rétrospectif : apport − notaire − travaux − frais bancaires (28 000 € sur l'exemple), c'est-à-dire la part que la CAF An.0 du moteur Rétrospectif n'absorbe pas. Propriété vérifiée dans les deux modes : CAF An.0 − apport à l'investissement = − apport total ⇒ aucun frais déduit deux fois. Division par zéro : rendement « — » si l'apport ≤ 0.
- **Tableaux** (onglet Plus-value, ordre 1 puis 2, logique pure `ui/plusValueTableaux.js`) : Tableau 1 « Enrichissement net patrimonial » (valeur vénale, CRD, VNR, impôt de revente **0 €** avec ligne visible et note, ENP) ; Tableau 2 « Enrichissement patrimonial net » (reprend l'ENP, + CAF cumulée, − apport à l'investissement, total, rendement sur apport à l'investissement). Le KPI « Enrichissement patrimonial net » de l'onglet = EPN de la dernière année.
- **Rétrospectif — valorisation** : VNR An.0 et base de la valeur vénale des années 1…N alignées sur la Projection (périmètre strict : aucune autre ligne du moteur modifiée).
- **Prompt de synthèse** (cohérence) : la ligne « Enrichissement patrimonial net » reprend l'EPN ; il est désormais listé « sensible aux charges » (il contient la CAF cumulée) ; l'ENP (valeur nette de revente) reste « non affecté ».

## 5. Nomenclatures corrigées (FR + EN)
| Avant | Après |
|---|---|
| Charges d'exploitation à l'acquisition (champ calculé, Bien) | Apport à l'exploitation – Frais de l'opération |
| Charges d'exploitation (carte du Récapitulatif) | Apport à l'exploitation – Frais de l'opération |
| Investissement affecté au bien | Apport à l'investissement – Financement du bien |
| (nouveau, Plus-value) | Enrichissement net patrimonial · Enrichissement lié à l'exploitation (CAF cumulée) · Enrichissement patrimonial net |
Texte de décomposition de l'apport mis à jour. Libellés comptables « Charges d'exploitation » (Comptabilité, glossaire EBE/ratio) volontairement inchangés. Aucun nom de variable interne renommé.

## 6. Fichiers
- **Créés** : `src/ui/plusValueTableaux.js` ; `src/ui/__tests__/sprintCorrectifPlusValue.test.js` ; `src/engine/__tests__/fixtures/referenceSprintCorrectifPV.json` ; `recette/sprint_correctif_pv/` (script + captures + résultats) ; ce rapport.
- **Modifiés** : `src/engine/apport.js`, `src/engine/index.js`, `src/engine/computeSimulation.js`, `src/engine/computeAllYears.js`, `src/Return-v3_57.jsx`, `src/ui/synthesePrompt.js`, `src/engine/__tests__/nonRegressionN7.test.js`, `src/ui/__tests__/synthesePrompt.test.js`, `src/ui/__tests__/synthesePromptRetro.test.js`, `CONTINUATION_IA.md`, `README.md`.
- **Supprimés** : aucun. **Laissés inchangés** : Flux, Performance (dont rf), Comptabilité, Régime fiscal, IS, TRI, VAN, point mort, persistance, moteur fiscal.

## 7. Tests exécutés (réellement)
- `npm ci && npm test` sur extraction propre de l'archive livrée : **1120/1120** (1094 d'origine + 26 nouveaux), 0 échec, 0 ignoré. Valeurs attendues des nouveaux tests calculées à la main.
- Cas du brief : PV latente 200 000/220 000 → +20 000 ; /200 000 → 0 ; /190 000 → −10 000 (Projection ET Rétrospectif) ; test §6 : 250 000 − 160 000 = 90 000 (tableau 1) ; 112 000 (sous-total) ; exemple de précision du fondateur : 100 000 + 30 000 − 20 000 = 110 000 ; plusieurs années et An.0 ; impôt de revente ≠ 0 simulé (emplacement actif) ; apport ≤ 0 → « — ».
- `npm run build` : code 0 (avertissement de taille de chunk préexistant).
- **Recette navigateur** (Chromium headless / Playwright, `recette/sprint_correctif_pv/recette_pv.py`) : **45/45** — Projection et Rétrospectif × FR et EN : carte du Récapitulatif, ordre des tableaux, VNR = valeur vénale − CRD, ENP = VNR − impôt, tableau 2 = reprise de l'ENP, apport affiché = carte de Bien & Financement à chaque année, EPN = ENP + CAF cumulée − apport (relations arithmétiques sur les valeurs **affichées**), libellés, mobile 390 px sans débordement, console sans erreur. Parcours de 10 onglets (Projection) et 9 (Rétrospectif) : aucune erreur console. Export HTML de Plus-value : contient les deux tableaux.

## 8. Tests existants adaptés (justifications dans les fichiers)
Références figées volontairement modifiées par les décisions du fondateur ; référence historique conservée, seules les clés concernées sont écartées de la comparaison, puis nouvelle référence complète figée : `nonRegressionN7.test.js` (Projection : seule la PV latente An.0 diffère — vérifié sur 14 cas ; Rétrospectif : seules les grandeurs dérivées de la valeur vénale diffèrent — vérifié sur 3 cas) ; `synthesePromptRetro.test.js` et `synthesePrompt.test.js` (seule la ligne EPN et les listes de périmètre changent ; la ligne attendue est recalculée à la main).

## 9. Écarts constatés / points hors périmètre rencontrés
- Le Rétrospectif change pour toute étude dont la valeur vénale d'acquisition ≠ prix d'achat (valeur vénale, PV latente, VNR, enrichissement, RE, TRI avec revente, détail IS sur PV) ; conséquence directe de l'arbitrage n°3.
- La variable `apport` de `TabIndicateurs` (déclarée, inutilisée) lit encore la VNR An.0 : sans effet, non touchée.
- La Rentabilité financière (rf) de Performance garde l'apport total comme base : non modifiée.
- Version applicative et CHANGELOG interne non modifiés (précédent du Sprint 32).

## 10. Travail restant / blocages
Aucun blocage. Restent (non traités) : impôt de revente réel (ENP/EPN sont avant impôt de cession), asymétrie d'agence Projection/Rétrospectif, mention de numéro de sprint à attribuer par ChatGPT (ce sprint est documenté « sprint correctif Plus-value »).

## 11. Confirmation
Le sprint suivant n'a pas été démarré.

## 12. Réserves
1. Référentiel YourStone v5 non vérifié (indisponible).
2. Le montant de la carte « Apport à l'investissement » diffère entre modes (20 000 € en Projection, 28 000 € en Rétrospectif sur l'exemple) à cause de l'asymétrie d'agence du moteur Rétrospectif ; l'EPN, lui, est indépendant de cette répartition (EPN_n = VNR_n + Σ CAF(1…n) − apport total).
3. « Rendement sur apport à l'investissement » = EPN / apport : indicateur cumulé, pas un rendement annuel (libellé repris du brief, non renommé).
4. Recettes d'export HTML Sprint 29 et de Flux Sprint 30 **non rejouées** (seul l'export de Plus-value a été vérifié) ; aucun test d'impression PDF.
5. La validation fonctionnelle (test d'usage réel) reste au fondateur.
