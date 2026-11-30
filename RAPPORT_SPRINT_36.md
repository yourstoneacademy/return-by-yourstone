# RAPPORT — Sprint 36 : Intégration des amortissements (Return by YourStone)

Statut : **LIVRÉ POUR RECETTE — NON VALIDÉ PAR LE FONDATEUR.** La recette utilisateur finale reste à réaliser (§10).
Base : `return-app-sprint35.zip` (Sprint 35 validé par le fondateur). Vérifiée avant toute modification : `npm ci`, **1172/1172 tests**, build OK, sous-onglets Plus-value Synthèse / Détail présents.

## 0. Arbitrages du fondateur (règle STOP appliquée)
Trois questions posées avant de coder, car le brief contredisait le code existant :
1. **Lignes existantes.** Performance → Détail comptable contient déjà « Dotation aux amortissements » (ligne « − » avant le REX) et « + Dotation aux amortissements » (avant la CAF), issues de l'ancienne approximation (80 % du prix + travaux ÷ durée, ou dotation saisie). Réponse : *« la nouvelle dotation remplace la ligne d'amortissement comptable précédente, qui n'était qu'une approximation ; c'est le nouveau calcul qui remplace l'ancienne valeur ».*
2. **Périmètre du remplacement.** Je signalais que cela fait changer REX, IS, résultat net et CAF (contraire au brief §2, §5, §8 et au critère « CAF identique avant/après ») et que la base par défaut 0 met la dotation à zéro pour les études existantes. Réponse : **« Remplacer aussi le calcul (CAF modifiée) »**.
3. Section « Amortissement comptable » de Hypothèses sim. : le fondateur avait d'abord choisi de la conserver ; devenue sans effet après l'arbitrage 2, **je l'ai retirée de l'écran** (une saisie sans effet aurait trompé l'utilisateur). Voir écart E2.

**Conséquence assumée :** la dotation par composants alimente REX, IS, résultat net et CAF de la Projection. Les critères du brief « CAF / flux / indicateurs identiques avant et après » ne s'appliquent donc plus tels quels : ils sont remplacés par une preuve d'équivalence (§6).

## 1. Résumé
1. **Hypothèses sim.** : nouvelle section « Amortissements par composants » — base amortissable libre (vide = 0), 4 composants éditables (40 %/50 ans, 10 %/30, 20 %/20, 20 %/15), total des parts libre (90 % par défaut, jamais forcé ni normalisé ni bloquant), tableau composants × An.0…An.N + ligne « Total des dotations », borné à l'horizon, recalcul immédiat.
2. **Moteur (Projection)** : `engine/amortissements.js` (fonctions pures) ; `computeSimulation` y lit la dotation (`dotation_amort`) et le cumul (`amort_cumules`, nouvelle clé, An.0 = 0).
3. **Performance → Détail comptable** : les deux lignes « Dotation aux amortissements » existantes affichent désormais la dotation par composants (pas de ligne dupliquée). La chaîne EBE → REX → RCAI → IS → résultat net → CAF reste arithmétiquement cohérente.
4. **Plus-value → Détail comptable** : après la VNR, « Dotation aux amortissements » puis « Amortissements cumulés » (An.0 = 0, cumul An.1…An.n). La Synthèse (10 lignes) est inchangée.

## 2. Fichiers
- **Créés** : `src/engine/amortissements.js` ; `src/domain/amortComposants.js` ; `src/engine/__tests__/sprint36.test.js` (25 tests) ; `recette/recette36.py` (+ `recette36_result.json`) ; ce rapport.
- **Modifiés (code)** : `src/engine/computeSimulation.js` ; `src/engine/index.js` ; `src/domain/scenario.js` ; `src/domain/adapters/engineInputs.js` ; `src/domain/adapters/legacyReturnAdapter.js` ; `src/ui/studyActions.js` (règle des 4 endroits) ; `src/ui/plusValueLignes.js` ; `src/Return-v3_57.jsx` (import, `initSimHypotheses`, section Hypothèses, `DetailPatrimonial`, 1 clé i18n `pv.row_amort_cumules`).
- **Modifiés (tests, avec commentaires « ADAPTATION JUSTIFIÉE (Sprint 36) »)** : `fixtures/casReference.js`, `nonRegressionN7.test.js`, `sprint24b.test.js`, `engineInputs.test.js`, `legacyReturnAdapter.test.js`, `etude.test.js`, `updateScenario.test.js`, `synthesePromptRetro.test.js`, `sprint35.test.js`, `application/chargesDetaillees.test.js`.
- **Docs** : `README.md`, `CONTINUATION_IA.md`.

## 3. Architecture
- Formule (vérifiée à la main dans les tests) : dotation d'un composant = base × % ÷ durée, constante de An.1 à An.durée, nulle ensuite et en An.0 ; pas de prorata, dégressif, valeur résiduelle ni rattrapage. Durée ≤ 0 ou base non positive ⇒ 0 (aucune division par zéro).
- `planAmortissements(base, composants, horizon)` → lignes par composant, total, cumul (exclut An.0), total des parts. L'horizon borne les colonnes ; le moteur n'affiche jamais d'année au-delà.
- Nouvelles clés de scénario `base_amortissable` / `amort_composants` ajoutées dans **les 4 endroits** (`createScenario`, `engineInputs`, `legacyReturnAdapter`, `SCENARIO_LEGACY_TO_DOMAIN`). Une étude sans ces clés reçoit base "" et les 4 composants par défaut.
- Le domaine n'importe pas le moteur : les composants par défaut y sont dupliqués (`domain/amortComposants.js`), l'égalité est testée.
- Plus-value : `LIGNES_DETAIL_PATRIMOINE` (12 lignes) pour le Détail ; `LIGNES_PATRIMOINE` (10) pour la Synthèse. Les valeurs sont lues, aucune formule de Plus-value n'est modifiée (`plusValueTableaux.js` non touché).
- Rétrospectif : inchangé (dotation observée) ; dans son Détail Plus-value, le cumul est celui des dotations observées An.1…An.n.

## 4. Impact chiffré (étude de test : loyer 1 800 €, prix 200 000 €, travaux 5 000 €, prêt 180 000 €, 10 ans)
| Cas | Dotation An.1 | IS An.1 | CAF An.1 | CAF cumulée An.10 |
|---|---:|---:|---:|---:|
| Ancienne méthode (équivalent) | 6 560 | 354 | 8 567 | 70 086 |
| **Nouveau défaut : base 0** | 0 | 1 338 | 7 583 | 60 246 |
| Composants, base 165 000 | 5 685 | 485 | 8 436 | 68 774 |

**Toute étude existante voit sa dotation passer à 0 (donc IS plus élevé, CAF plus basse) tant que sa base amortissable n'est pas saisie.** C'est la conséquence directe de l'arbitrage (« base 0 par défaut, aucun calcul automatique »).

## 5. Tests
- **`npm test` : 1197/1197** (1172 existants + 25 nouveaux), 0 échec. Build : OK (`vite build`, avertissement de taille de chunk préexistant).
- Nouveaux tests : valeurs par défaut ; domaine = moteur ; liste absente → défauts ; total 60/100/150 % accepté sans normalisation ; base nulle/vide/absente/non numérique ; dotation par composant (800 ; 333,33 ; 1 000 ; 1 333,33 pour 100 000 €) ; arrêt à la durée propre (An.15/20/30/50 puis 0) ; total exact ; durée ≤ 0 ; cumul exclut An.0 ; horizon N+1 colonnes ; horizon court ; intégration moteur ; base 0 ⇒ REX = EBE, CAF = résultat net ; chaîne comptable cohérente ; **VNR, PV latente, valeur vénale, CRD, capital, loyers, charges, EBE, intérêts identiques quelle que soit la base** ; **ENP / EPN / VNR / impôt de revente ne lisent ni la dotation ni le cumul** (valeurs de dotation falsifiées ⇒ tableaux identiques) ; Rétrospectif inchangé ; ordre exact des 3 lignes Plus-value ; An.0 = 0 ; cumul de repli Rétrospectif ; structure du code.
- **Non-régression par équivalence** : les 14 cas de référence (références N7, 24C, 25, 32, correctif PV) sont rejoués avec un composant unique 100 %/25 ans sur base 128 000 (= ancienne dotation théorique 5 120 ; 130 000 pour le cas « dotation saisie 5 200 ») et **restent identiques à l'octet**, hormis la clé additive `amort_cumules` (écartée des comparaisons, vérifiée par `sprint36.test.js`). Les prompts de Synthèse IA (projection) restent identiques octet pour octet avec la même équivalence. Cela prouve que seule la source de la dotation a changé.
- Tests adaptés : listes de clés de scénario (Model Freeze, adaptateurs, storage brut), test Sprint 24B « dotation 0 saisie » (réécrit : l'ancienne hypothèse est ignorée), test Sprint 35 des « 10 lignes » (le Détail en a désormais 12, les 10 d'origine conservées dans l'ordre), borne de zone d'un test Sprint 14.

## 6. Tests navigateur (Chromium/Playwright sur le build, `recette/recette36.py`) : **43/43 OK**
Section et 4 composants par défaut, total 90 %, base 0 ⇒ tableau à 0, base 100 000 ⇒ 800 / 333 / 1 000 / 1 333 et total 3 467 (An.16 : 2 133), total 130 % accepté sans message, durée modifiée, persistance après rechargement, horizon 5 ans ⇒ 6 colonnes, Performance Détail (ligne présente, An.1 = 3 467, CAF renseignée), Plus-value Détail (ordre VNR / dotation / cumulés, An.0 = 0, An.1 = 3 467, An.2 = 6 933, 20 années sans défilement à 1440 px), Synthèse inchangée (10 lignes), VNR / PV / CRD / impôt identiques base 0 vs 100 000, tablette 820 px et mobile 390 px (sans débordement de page), EN (« Accumulated depreciation »), export HTML du Détail (contient les nouvelles lignes), aucune erreur console. Captures : `s36_*.png`.

## 7. Non-régression
Sprint 35 (sous-onglets, 20 colonnes à 1440 px, Synthèse à 10 lignes), Plus-value, Performance, Flux, exports : testés (tests + navigateur). Performance et Flux lisent la même clé `dotation_amort` : leurs valeurs suivent la nouvelle dotation (voulu).

## 8. Problèmes rencontrés
- Une première édition de ma part a écrasé par erreur une section de l'onglet Régime Fiscal (marqueur de recherche ambigu) ; détectée immédiatement au diff, **restaurée depuis l'archive Sprint 35** puis la modification réappliquée ; le diff final ne touche que les zones prévues.
- Fixtures de non-régression : voir §5 (équivalence à composant unique).

## 9. Réserves et écarts
- **E1 — Brief §2, §5, §8 et critères « CAF / flux / indicateurs identiques »** : non respectés sur arbitrage explicite du fondateur (§0). CAF, REX, IS, résultat net, flux, FTDi, DSCR, TRI, enrichissement de la Projection changent avec la dotation. VNR, valeur vénale, PV latente, CRD, capital, impôt de revente (formules) : inchangés.
- **E2 — Section « Amortissement comptable » (dotation annuelle saisie / théorique)** retirée de Hypothèses sim. (sans effet après E1). L'hypothèse `dotation_amort` reste dans les données, non lue.
- **E3 — Pas de ligne supplémentaire dans Performance** : les deux lignes existantes sont remplacées (arbitrage), pas dupliquées.
- **R1 — Régime Fiscal** : « Dotation théorique », « Durée d'amortissement » et l'étape 2 du démarrage guidé (« votre dotation annuelle théorique ») décrivent encore l'ancienne méthode, désormais sans effet sur les calculs. Non modifié (hors périmètre) — à traiter dans un sprint dédié.
- **R2 — Études existantes** : dotation 0 tant que la base n'est pas saisie (§4). Aucun message d'alerte n'est affiché (non demandé).
- **R3 — `detail_tri.amortCumules`** (TRI avec revente, impôt théorique sur plus-value du TRI) lit le cumul réel des composants (auparavant dotation × n).
- **R4 — Écran Hypothèses sim.** : libellés français uniquement (préexistant) ; seule la ligne « Amortissements cumulés » du Détail Plus-value est traduite (FR/EN).
- **R5 — Largeur** : à 1400 px le Détail Plus-value déborde de 30 px, à l'identique du Sprint 35 (mesuré sur son build) ; le critère validé Sprint 35 (1440 px) est tenu.
- Terrain : exclu par l'utilisateur de la base saisie ; aucune déduction automatique.

## 10. Recette manuelle du fondateur (distincte des tests automatisés)
1. Ouvrir une Projection → **Hypothèses sim.** → section « Amortissements par composants » : 4 composants 40/50, 10/30, 20/20, 20/15 ; total 90 % ; base vide ; tableau à 0.
2. Saisir une base (ex. 100 000) : le tableau se remplit (gros œuvre 800 ; façades 333 ; IGT 1 000 ; agencements 1 333 ; total 3 467 en An.1). Vérifier que les agencements s'arrêtent après An.15 et l'IGT après An.20.
3. Modifier des parts pour dépasser 100 % (ex. gros œuvre 80 %) : aucun blocage, aucune correction automatique.
4. Réduire la durée de projection à 5 ans : le tableau s'arrête à An.5.
5. **Performance → Détail comptable** : ligne « Dotation aux amortissements » = total du tableau pour chaque année ; EBE − dotation = REX ; résultat net + dotation = CAF.
6. **Plus-value → Détail comptable** : après la VNR, « Dotation aux amortissements » puis « Amortissements cumulés » ; An.0 = 0 ; cumul = somme An.1…An.n. VNR, plus-value latente, ENP, EPN, impôt de revente : identiques avec une base 0 et une base saisie (hors effet CAF sur ENP/EPN).
7. Vérifier la Synthèse de Plus-value (10 lignes inchangées), Flux, export HTML, sur desktop, tablette et mobile.
8. **Décision attendue :** confirmer que l'impact CAF sur les études existantes (dotation 0 tant que la base est vide) est acceptable, ou demander une reprise (ex. préremplissage de la base à la migration).
