# Rapport Sprint 44 — Acquisition FAI, affectation prioritaire de l'apport, harmonisation de la Synthèse

Base : return-app-sprint43.zip (SHA-256 948855684db2c01d78730830213560770fabe53bd71f3c27521847401704bedc), version v3.57 inchangée.
Statut : **TERMINÉ AVEC RÉSERVES** — tous les critères d'acceptation techniques sont remplis ; trois points sont soumis à l'arbitrage du Product Owner (§10). Sprint 45 non démarré.

## 1. Résumé des changements
**Métier / moteur**
- Prix saisi = **Prix d'achat (FAI)**, référence unique. Frais d'agence et mobilier : champs conservés, **informatifs**, n'entrent plus dans aucun calcul.
- **Coût d'acquisition = prix FAI + frais de notaire + travaux à l'acquisition** (frais bancaires toujours exclus).
- **Apport en fonds propres requis = coût d'acquisition + frais bancaires − montant total emprunté** ; brut négatif conservé, apport plafonné à 0 pour l'affectation, alertes de surfinancement inchangées.
- **Affectation stricte de l'apport** : frais bancaires → frais de notaire + travaux → prix FAI (formules AF / AA / AI / AN du sprint), dans une **source unique** `decompositionApport`.
- An.0 : charges d'exploitation = notaire + travaux dans **les deux modes** (l'asymétrie Projection / Rétrospectif sur l'agence disparaît).
- Valeur d'origine immobilisée = prix FAI (mobilier non ajouté) → VNC, plus-value, impôt de revente, tableaux Plus-value et EPN cohérents.
**Interface**
- Synthèse de Bien & Financement : bloc « Affectation de l'apport personnel » (barre de répartition + 3 postes toujours visibles, même à 0 € + total ; ligne « Apport non affecté » seulement s'il existe), cohérent avec la refonte du Sprint 41.
- Libellés validés appliqués (FR et EN) et deux textes d'aide exacts pour Frais d'agence et Prix du mobilier ; plus aucune mention « prix net vendeur » ni « + frais d'agence / mobilier ».

## 2. Anciennes et nouvelles formules
| Élément | Avant (Sprint 43) | Après (Sprint 44) |
|---|---|---|
| Coût d'acquisition | prix net vendeur + frais d'agence + notaire + travaux + mobilier | **prix FAI + notaire + travaux** |
| Apport requis | coût + frais bancaires − emprunts | idem, avec le nouveau coût |
| Charges d'exploitation An.0 (Projection) | notaire + travaux + agence | **notaire + travaux** (= Rétrospectif) |
| Apport à l'investissement (flux, récapitulatif, Plus-value) | apport − (notaire + travaux + agence) − frais bancaires (Rétro : sans agence) | **apport − (notaire + travaux) − frais bancaires** (identique dans les deux modes) |
| Affectation pédagogique de l'apport | inexistante | AF = min(A, F) ; AA = min(S1, N + T) ; AI = min(S2, P) ; AN = max(S2 − AI, 0) |
| Valeur d'origine immobilisée | prix d'achat + valeur du mobilier | **prix d'achat FAI** |
| VNC (TRI interne, déjà prix seul) / VNC fiscale | divergentes de la valeur du mobilier | **cohérentes** (même base FAI) |
Exemple de référence (150 000 / 10 000 / 5 000 / 3 000 / 158 000) : coût 165 000 € ; apport 10 000 € = 3 000 + 7 000 + 0.

## 3. Source unique de l'apport (`engine/apport.js`)
`decompositionApport(bien)` retourne : coût, montant emprunté, apport requis (brut et plafonné), frais bancaires, notaire, travaux, prix FAI, apport aux frais bancaires, aux frais d'acquisition, à l'investissement, apport non affecté, total affecté, et `fluxInvestissement`. `detailInvestissementAn0` (An.0 du moteur) et `apportInvestissement` (récapitulatif, tableaux Plus-value) n'en sont que des **vues** ; l'écran lit `decompositionApport` et ne recalcule aucune répartition (test sur le texte source). Plus de calcul parallèle ni de déduction séparée de l'agence.
`fluxInvestissement = apport − (notaire + travaux) − frais bancaires`, non plafonné : c'est l'identité comptable de l'An.0 (FTDi An.0 = CAF An.0 − fluxInvestissement), égale à l'apport affecté à l'investissement tant que l'emprunt ne dépasse pas le prix. Voir §10, point 1.

## 4. Audit des usages `frais_agence` / `valeur_mobilier` / `prix_achat` (recherche globale, aucun remplacement aveugle)
- **Informatifs (inchangés)** : champs de saisie et modèle d'étude (`Return-v3_57.jsx`), `domain/acquisition.js`, `legacyReturnAdapter`, `engineInputs`, mapping d'import/export `studyActions.js` (données conservées, aucune suppression dans les études existantes).
- **Calcul d'acquisition / apport (corrigés)** : `coutAcquisition.js` (le détail retourne toujours agence et mobilier, hors total), `apport.js`, `computeSimulation.js` (An.0), `computeAllYears.js` (An.0, déjà sans agence : confirmé cohérent).
- **Patrimoine / revente / fiscal (corrigés)** : `impotRevente.valeurOrigineImmobilisee` (mobilier retiré), référence « prix d'achat » des tableaux Plus-value (`plusValueLignes`, via la valeur d'origine), textes d'aide VNC.
- **Inchangés par audit** : `calcTRI` et VNC interne (prix − amortissements : déjà sans mobilier, désormais alignée sur la valeur d'origine), `amortissements`, `amortissementsComposants`, `deficitsReportables`, base amortissable du Rétrospectif (`prix × 80 % + travaux`), plus-value latente (valeur vénale − prix FAI), alerte de surfinancement (lit le coût via la source unique), prompt de la Synthèse IA (lit les mêmes sources, texte non modifié : tests d'invariance conservés).
- **Export** : l'export HTML et le prompt lisent les écrans / sources ci-dessus ; aucune donnée d'export propre à l'agence ou au mobilier.

## 5. Audit patrimoine, amortissement, revente
Revente : valeur d'origine = prix FAI → VNC = prix FAI − amortissements cumulés ; résultat exceptionnel = valeur vénale − VNC ; impôt = barème IS existant (inchangé) ; plus-value latente = valeur vénale − prix FAI. À mobilier renseigné ou vide : strictement identique (test). Amortissements : aucune règle modifiée (la base utilise déjà le prix seul). Aucune contradiction bloquante imposant un STOP ; observations à arbitrer au §10 (points 2 et 3).

## 6. Projection / Rétrospectif (audit)
Sur les trois scénarios testés (avec agence 8 000 et mobilier 5 000) : An.0 identique dans les deux modes — charges (notaire + travaux), résultat financier (− frais bancaires), RCAI, CAF et CAF cumulée, flux de trésorerie (− apport), capital emprunté, frais bancaires, décomposition de l'apport — et années d'exploitation inchangées. Aucune double comptabilisation : CAF An.0 = −(notaire + travaux + frais bancaires) **quel que soit l'apport** ; l'affectation pédagogique n'ajoute rien au compte de résultat, à la CAF ni aux flux.

## 7. Tests
- **Réussis** : suite globale `npm test` **1278 / 1278** (1266 + 12 nouveaux) ; `npm run build` OK ; recette navigateur réel **73 / 73** (Chromium ; archive Sprint 43 servie en parallèle ; Projection et Rétrospectif ; desktop, tablette 820 px, mobile 390 px).
- **Échoués** : aucun. **Non exécutés / bloqués** : recette manuelle du fondateur, impression PDF, Safari/Firefox, appareils réels.
- Nouveaux tests (`engine/__tests__/sprint44.test.js`, valeurs calculées à la main) : coût FAI, agence/mobilier sans effet, jamais NaN ; exemple de référence ; **10 cas d'affectation obligatoires** + propriétés d'ordre de priorité sur 648 situations ; source unique ; indépendance agence/mobilier (projection, rétrospectif, VNC, impôt de revente, Plus-value) ; valeur d'origine ; Projection/Rétrospectif ; absence de double comptage ; persistance ; harmonisation des libellés ; bloc de Synthèse.
- **Sprint 43 conservé** : la référence `fixtures/reference_sprint43.json` (sorties du moteur Sprint 43 sur 14 scénarios dont prêts à 0 %, ADI, taux absent) est reproduite **au caractère près** (projection et rétrospectif) ; à l'écran, études sans agence ni mobilier : 6 vues identiques au Sprint 43 (prêts positifs, 0 % + positif, 0 % seul ; Projection et Rétrospectif).
- **Recette écran** : exemple de référence 165 000 € / 10 000 € / 3 000 + 7 000 + 0 ; six situations d'apport (2 000, 3 000, 18 000, 48 000, 0, surfinancement) ; plusieurs prêts ; agence 9 500 € et mobilier 6 000 € → Synthèse, Performance, Plus-value, Synthèse, Indicateurs et Flux **identiques** ; saisie en direct (agence/mobilier sans effet, notaire +1 000 € → +1 000 € d'apport affecté aux frais d'acquisition) ; plus aucun texte « net vendeur » ; 0 erreur console.
- **Tests existants adaptés** (« ADAPTATION JUSTIFIÉE (Sprint 44) », mêmes scénarios, valeurs recalculées à la main, aucun test supprimé sans remplacement) : `sprint24b`, `sprint24c`, `sprint25`, `sprint32` (moteur) ; `sprint33`, `sprint37`, `sprint38`, `sprint41`, `sprintCorrectifPlusValue` (UI) ; `sprint43TauxZero` + fixtures (référence régénérée à agence vide, 3 scénarios ajoutés). Exemple : coût 228 000 → 220 000, apport 51 000 → 43 000, CAF An.0 −31 000 → −23 000 ; l'investissement (20 000) est resté identique, ce qui confirme l'identité comptable.

## 8. Fichiers modifiés (depuis le Sprint 43)
- Moteur : `engine/coutAcquisition.js`, `apport.js`, `impotRevente.js`, `computeSimulation.js` (commentaires), `computeAllYears.js` (commentaire), `index.js` (export).
- Interface : `Return-v3_57.jsx` (libellés FR/EN, aides, `TabBien` : source unique + bloc d'affectation, commentaires), `ui/plusValueLignes.js` (commentaire), `ui/synthesePrompt.js` (commentaire).
- Tests : 9 fichiers adaptés (liste §7), 12 nouveaux dans `engine/__tests__/sprint44.test.js`, `fixtures/scenariosSprint43.js`, `fixtures/reference_sprint43.json` (remplace `reference_sprint42.json`).
- Recette / docs : `recette/sprint44/` (script + captures), `CONTINUATION_IA.md`, ce rapport.
- Non modifiés : `package.json`, domaine, application, persistance, `calcTRI`, amortissements, déficits, moteur des prêts du Sprint 43, paramètres de crédit, ADI, TEG (valeur inchangée, seul le libellé change).

## 9. Captures
`recette/sprint44/captures/` : `synthese_exemple_reference`, `synthese_affectation_trois_postes`, `synthese_affectation_surfinancement`, `synthese_mobile`, `synthese_tablette`, `detail_apres`.

## 10. Points d'arbitrage, anomalies et réserves (rien n'a été corrigé hors périmètre)
1. **Arbitrage PO — financement supérieur au prix (cas « 110 % », courant).** Quand l'emprunt dépasse le prix, l'affectation validée donne 0 € à l'investissement et 0 € aux frais d'acquisition (l'apport ne couvre que les frais bancaires), alors que le flux comptable de l'An.0 (`fluxInvestissement`) devient négatif (les frais de notaire et travaux sont financés par l'emprunt). J'ai conservé ce flux algébrique pour l'An.0, le récapitulatif et les tableaux Plus-value afin de ne pas compter deux fois ces frais (comportement antérieur inchangé, sans agence). Conséquence visible : dans ce cas, « Apport à l'investissement – Financement du bien » du récapitulatif (négatif) diffère de « Apport à l'investissement (prix d'achat FAI) » de la Synthèse (0 €). Si le PO préfère afficher partout la valeur plafonnée, l'EPN et le récapitulatif changeraient (double comptage à arbitrer).
2. **Impact sur les études existantes.** Un prix saisi jusqu'ici comme « net vendeur » est désormais lu comme prix FAI : pour une étude avec 8 000 € d'agence et 5 000 € de mobilier, coût d'acquisition et apport baissent de 13 000 €, la CAF d'An.0 de la Projection est moins négative, la valeur d'origine et la VNC changent de la valeur du mobilier. Aucune donnée n'est modifiée ni migrée (non demandé) ; le PO peut vouloir informer les utilisateurs ou proposer une revue du prix saisi.
3. **Observations fiscales / comptables (aucune règle modifiée, aucun STOP déclenché)** : (a) la base amortissable (`prix × 80 % + travaux`) s'applique désormais à un prix FAI qui contient les frais d'agence et le mobilier (amortis sur la durée du bien) ; (b) la valeur d'origine immobilisée (prix FAI seul) ne contient ni travaux ni frais de notaire alors que les amortissements cumulés incluent les dotations sur travaux, comme avant le sprint.
4. Les clés de libellé inutilisées `tabbien.label_prix_hors_mobilier` et `tabbien.hint_prix_net_vendeur` (code mort, non référencées) conservent l'ancienne sémantique « net vendeur » ; non supprimées (nettoyage hors périmètre).
5. L'ancien script `recette/sprint41/recette41.py` attend encore des libellés d'avant le Sprint 44 (archive de recette, non rejoué).
6. Le bloc « Lecture de l'opération » (Sprint 41) a été reformulé avec le vocabulaire validé (hors périmètre strict, pour la cohérence de la page).
