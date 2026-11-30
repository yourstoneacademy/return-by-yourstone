# Rapport de fin de Sprint 37 — VNC, impôt de revente, Flux exceptionnel de revente, Synthèse Plus-value

Statut : **complétude technique atteinte — validation fondateur NON déclarée** (Standard v8.5 §13 bis.4).
Brief exécuté : « Sprint 37 — VNC, fiscalité de revente et Synthèse Plus-value » (version corrective, arbitrages déjà tranchés). Le sprint 38 n'est pas démarré.

## 1. État initial vérifié
- Archive `return-app-sprint36.zip` : `npm ci` OK ; `npm test` = 1197/1197 ; build OK.
- Socle Sprint 35 (sous-onglets Synthèse / Détail comptable) et Sprint 36 (amortissements par composants, clé moteur `amort_cumules`) présents.

## 2. Ce qui a été fait
1. **VNC** — nouvelle ligne « VNC (Valeur nette comptable) » dans Plus-value → Détail comptable, juste sous « Amortissements cumulés » (ordre : VNR, Dotation, Amortissements cumulés, VNC).
   - Valeur d'origine immobilisée = **prix d'achat + valeur du mobilier** (onglet Bien et financement), même convention en Projection et Rétrospectif.
   - VNC(n) = origine − amortissements cumulés(n). An.0 : cumul = 0, VNC = origine.
   - Amortissements cumulés : Projection = `amort_cumules` du moteur Sprint 36 ; Rétrospectif = somme des dotations observées (même convention que le Détail Sprint 36).
   - Aucune clamp à 0 (formule du brief appliquée telle quelle).
2. **Impôt de revente** — résultat exceptionnel = valeur vénale estimée − VNC ; impôt = barème IS progressif de Régime fiscal (taux réduit jusqu'au seuil, 25 % au-delà) si résultat > 0 ; **0** si résultat ≤ 0 (aucun déficit, report ni imputation). L'impôt remplace la neutralisation à 0 dans les tableaux Plus-value ; ENP = VNR − impôt (formule inchangée), EPN = ENP + CAF cumulée − apport − capital remboursé (inchangée).
3. **Renommage** « Enrichissement net patrimonial (ENP) » → « Flux exceptionnel de revente » + note explicative imposée par le brief.
4. **Synthèse Plus-value** — tableau « Évolution de la valeur patrimoniale » et ses 3 notes supprimés ; 4 KPI conservés ; sélecteur d'année (An.1 à An.N, An.0 exclu, An.1 par défaut) réutilisant `resoudreAnneeSelectionnee` et les mêmes libellés/présentation que Performance et Flux ; les 4 KPI se lisent pour l'année choisie.

## 3. Explication des calculs et de leur intégration
- `src/engine/impotRevente.js` (NOUVEAU, fonctions pures, lecture seule) : `valeurOrigineImmobilisee`, `amortCumulesParAnnee`, `baremeISRevente`, `impotBaremeIS`, `fiscaliteRevente`.
- Barème : paramètres lus comme le moteur du mode — Projection : hypothèses de simulation prioritaires sur Régime fiscal ; Rétrospectif : Régime fiscal seul ; seuil par défaut 42 500 €. Le taux normal 25 % est la constante déjà affichée « 25 % » (non paramétrable) dans Régime fiscal.
- Même expression que `calculIs` (computeSimulation) et que l'IS théorique (computeAllYears) ; ces moteurs ne sont **pas** modifiés. L'égalité est verrouillée par un test (impôt(RCAI) = IS de la Projection, années sous et au-dessus du seuil).
- `ui/plusValueTableaux.js` : le 3ᵉ paramètre `impotRevente` accepte un nombre OU une fonction `(ligne) => montant` (rétro-compatible, défaut 0 conservé pour la Synthèse IA).
- `construireTableauxPlusValue` (Return-v3_57.jsx) : **helper unique** appelé par Plus-value ET par le tableau EPN de l'onglet « Synthèse » — les deux écrans appliquent la même règle fiscale (sinon l'ENP/EPN de l'onglet Synthèse serait resté à impôt 0).
- `ui/plusValueLignes.js` : `LIGNES_DETAIL_PATRIMOINE` passe à 13 lignes ; la ligne VNC lit une valeur calculée par l'appelant (aucune formule dans ce module).

Exemple (étude de test : prix 200 000, mobilier 8 000, base amortissable 100 000, composants par défaut, revalorisation 2 %) : origine 208 000 ; VNC An.1 = 204 533 ; An.15 = 156 000 ; An.16 = 153 867. An.10 : valeur vénale 249 894, VNC 173 333, résultat 76 561, impôt = 6 375 + (76 561 − 42 500) × 25 % ≈ 14 890.

## 4. Fichiers
Créés : `src/engine/impotRevente.js`, `src/ui/__tests__/sprint37.test.js`, `recette/recette37.py`, `recette/recette37_result.json`, `RAPPORT_SPRINT_37.md`.
Modifiés : `src/Return-v3_57.jsx`, `src/engine/index.js` (export du nouveau module), `src/ui/plusValueLignes.js`, `src/ui/plusValueTableaux.js`, `CONTINUATION_IA.md`, et 5 fichiers de tests existants (adaptations justifiées, §7).
Supprimés : aucun.
Inchangés (SHA-256 identiques à l'archive Sprint 36) : `engine/computeSimulation.js`, `engine/computeAllYears.js`, `engine/calcTRI.js`, `engine/amortissements.js`, `engine/calculRetrospectif.js`, `ui/synthesePrompt.js`.

## 5. Inventaire du renommage ENP → « Flux exceptionnel de revente » (FR et EN)
- `pv.row_enp` : ligne du Détail comptable.
- `pv.t1_total` : ligne du tableau EPN (onglet Synthèse).
- `pv.t1_info` (formule), `pv.enp_stock_note` (note imposée), `pv.t1_note` (note fiscale mise à jour) : notes du Détail.
- `pv.kpi_enrichissement_sub` : sous-titre du KPI « Enrichissement patrimonial net ».
- `pv.t2_info` : formule de l'EPN.
- Non renommé volontairement : Synthèse IA et son prompt (`synthesePrompt.js`, hors périmètre) ; commentaires de code ; rapports historiques.
- Un test balaie les chaînes de l'interface : plus aucune occurrence de « Enrichissement net patrimonial », « (ENP) » ou « Net property equity ».

## 6. Écarts au brief / ajouts nécessaires à la cohérence
1. Note de bas de page « Fiscalité sur la plus-value non intégrée » (pv.warn_*) : devenue fausse ; reformulée (« Fiscalité de revente simplifiée », VNC avec mobilier, barème IS, pas de déficit/report ; VNR et plus-value latente restent avant impôt).
2. Glossaire VNC (infobulle de la nouvelle ligne) : formule alignée sur la convention du sprint (prix d'achat + mobilier − amortissements cumulés).
3. Note `pv.t1_note` (impôt neutralisé) réécrite — conséquence directe de l'impôt réel.
4. Notes supprimées de la Synthèse (`note_vnr`, ENP, impôt) : la note VNR n'est plus affichée nulle part ; le Détail conserve les notes ENP/impôt.
5. Helper `construireTableauxPlusValue` et passage de `hypotheses` / `simHypotheses` à TabPlusValue et TabSyntheseResultats (nécessaire pour appliquer le barème).

## 7. Tests
- `npm test` : **1221/1221** (1197 existants + 24 nouveaux dans `sprint37.test.js`).
- Adaptations de tests existants (marquées « ADAPTATION JUSTIFIÉE (Sprint 37) ») : `sprint36` (13 lignes dans le Détail), `sprint33` (2), `sprint34` (4), `sprint35` (4), `sprintCorrectifPlusValue` (2). Elles portent uniquement sur la structure du JSX : tableau de Synthèse supprimé, libellé renommé, notes déplacées, helper unique. Aucune valeur financière attendue n'a été modifiée.
- Tests nouveaux : VNC An.0 / An.1 / An.2 / An.15 / An.16 (valeurs écrites à la main), base 0, indépendance vis-à-vis de la VNR et de la valeur vénale, Rétrospectif, horizon court/long, ordre des lignes, barème (tranches, ≤ 0, NaN), égalité avec l'IS des moteurs, résultat négatif/nul, ENP = VNR − impôt, EPN inchangé, TRI non modifié (VNC interne du TRI inchangée), libellés FR/EN, sélecteur An.1 à An.N, export, helper.

## 8. Build et vérifications navigateur
- `vite build` : OK.
- Recette Chromium (Playwright, serveur de développement, `recette/recette37.py`) : **58/58 PASS** — Détail (ordre, valeurs VNC et impôt, notes, 1440 px), Synthèse (tableau absent, KPI, sélecteur, changement d'année, retour An.1), cohérence avec le tableau EPN de l'onglet Synthèse, Performance / Flux / Indicateurs / Régime Fiscal, simulations de 2, 10 et 20 ans, Rétrospectif, tablette 820 px, mobile 390 px, anglais, export HTML (Synthèse et Détail), console sans erreur.
- **Non exécuté** : test sur le build de production servi (la recette tourne sur `vite` dev) ; navigateurs autres que Chromium ; lecteur d'écran.
- Information : à 1400 px le Détail déborde de 30 px, à l'identique des Sprints 35 et 36 (critère : 1440 px, respecté).

## 9. Non-régression
Sprint 35 et 36 conservés (suite de tests complète verte) ; Performance, Flux, Indicateurs, Régime Fiscal s'affichent ; moteurs d'exploitation, TRI et amortissements inchangés (SHA identiques) ; Synthèse IA et prompt inchangés.

## 10. Réserves et anomalies (à arbitrer, rien n'a été modifié)
1. **Synthèse IA** : son prompt lit encore l'impôt neutralisé à 0 → ENP/EPN transmis à l'IA différent de ceux affichés (hors périmètre, brief).
2. **TRI avec revente** : conserve sa propre convention (VNC = prix d'achat − cumul, plancher 0 ; IS sur plus-value à 25 % fixe). Il diffère donc de la nouvelle VNC (avec mobilier) et du barème. Chantier ultérieur prévu par le brief.
3. **VNC sans plancher** : si la base amortissable saisie × durées dépasse la valeur d'origine, la VNC peut devenir négative (formule du brief appliquée telle quelle) et le résultat exceptionnel augmente. La base amortissable n'est pas bornée par la valeur d'origine.
4. **Plus-value latente** (valeur vénale − prix d'achat) inchangée : notion distincte du résultat exceptionnel (valeur vénale − VNC), les deux coexistent dans l'onglet.
5. **An.0** : l'impôt est calculé à l'identique (valeur vénale d'acquisition − origine) ; il est nul dans l'étude de test, mais peut être positif si la valeur vénale d'acquisition dépasse l'origine.
6. **Rétrospectif** : seules les dotations saisies sont cumulées ; une année sans dotation saisie ne contribue pas au cumul.
7. **Constante 25 %** dupliquée dans `impotRevente.js` (les moteurs n'étant pas modifiables) ; sa cohérence est testée.
8. Le KPI de la Synthèse Plus-value se lit désormais par défaut en An.1 (et non plus sur la dernière année), conformément au brief.

## 11. Recette manuelle fondateur (séparée des tests automatisés)
Étude de départ : Projection, prix 200 000 €, mobilier 8 000 €, base amortissable 100 000 € (Hypothèses sim.), composants par défaut, revalorisation 2 %, 20 ans.
1. Plus-value → Détail comptable : vérifier l'ordre VNR / Dotation / Amortissements cumulés / VNC. VNC An.0 = 208 000 ; An.1 ≈ 204 533 ; An.16 ≈ 153 867.
2. Passer le mobilier à 0 : VNC An.0 = 200 000. Remettre 8 000.
3. Même Détail : « Impôt lié à la revente » = 0 en An.0 ; > 0 en An.10 (≈ 14 890) ; « Flux exceptionnel de revente » = VNR − impôt. Lire la note sous le tableau.
4. Régime Fiscal : changer le taux IS réduit (ex. 10 %) ou le seuil → l'impôt de revente de An.10 change ; Hypothèses sim. : le même paramètre de simulation, s'il est saisi, a priorité.
5. Plus-value → Synthèse : plus de tableau ; 4 KPI ; sélecteur « Année analysée » (An.1 à An.20, An.0 absent) ; An.1 par défaut ; choisir An.10 puis An.20 → les 4 KPI changent ; revenir sur Détail comptable puis Synthèse.
6. Onglet Synthèse (tableau « Enrichissement patrimonial net ») : ligne « Flux exceptionnel de revente » identique à celle du Détail.
7. Rechercher « Enrichissement net patrimonial » / « ENP » dans l'application : plus d'occurrence (hors Synthèse IA).
8. Mode Rétrospectif : VNC = origine − dotations saisies cumulées ; sélecteur limité aux années saisies.
9. Tablette et mobile : Synthèse lisible, sélecteur utilisable, Détail sans débordement de page.
10. Export HTML depuis Synthèse (année choisie reprise) et depuis Détail comptable.
11. Vérifier Performance et Flux de trésorerie (Synthèse et Détail) et Indicateurs : valeurs inchangées par rapport au Sprint 36.

Le sprint n'est pas déclaré validé : la validation appartient au fondateur.
