# RAPPORT — Sprint 33 : plus-value latente annuelle et enrichissement annuel généré (Return by YourStone)

Statut : **TERMINÉ AVEC RÉSERVES** (§9). La validation du sprint relève du fondateur. **Le sprint suivant n'a pas été démarré.**
Base : livrable du sprint correctif Plus-value (`return-app-sprint-correctif-plus-value.zip`). **Les moteurs (Projection et Rétrospectif) n'ont pas été modifiés** (comparaison fichier par fichier avec le livrable précédent : identiques).

## 1. Résumé des modifications
1. **Renommage (§3A)** : l'indicateur « Plus-value latente » de l'onglet Plus-value devient « Plus-value latente cumulée » (KPI et ligne du premier tableau ; EN « Cumulative unrealized capital gain »). Formule et valeur inchangées (lecture de `plus_value_latente` du moteur). Le libellé et la clé du glossaire restent « Plus-value latente ».
2. **Plus-value latente annuelle (§3B)** : nouvelle ligne dans le premier tableau (tableau d'évolution), sous la plus-value cumulée. An.0 = valeur vénale d'acquisition − prix d'achat ; An.n = valeur vénale An.n − An.(n−1), valeurs du moteur. Valeurs négatives acceptées.
3. **Enrichissement annuel généré (§3C)** : bloc ajouté en bas du tableau 2, trois lignes : « Enrichissement lié à l'exploitation (CAF de l'année) », « Enrichissement lié à la revalorisation (plus-value latente de l'année) », « Enrichissement annuel total généré » = CAF annuelle + plus-value latente annuelle. Note explicative sur le capital emprunté sous le tableau.
4. **Arbitrage du fondateur sur la contradiction (§8)** : voir §8 du présent rapport (option C).

## 2. Fichiers
- **Créés** : `src/ui/__tests__/sprint33.test.js` ; `recette/sprint33/recette33.py` (+ captures et résultats) ; ce rapport.
- **Modifiés** : `src/ui/plusValueTableaux.js` (logique pure : lignes annuelles, capital remboursé cumulé, EPN) ; `src/Return-v3_57.jsx` (onglet Plus-value : libellés, ligne annuelle, ligne « capital remboursé cumulé », bloc annuel, notes) ; `src/ui/synthesePrompt.js` (commentaires seulement) ; tests `sprintCorrectifPlusValue.test.js`, `synthesePrompt.test.js`, `synthesePromptRetro.test.js` (formule EPN) ; `recette/sprint_correctif_pv/recette_pv.py` (adaptée) ; `CONTINUATION_IA.md`, `README.md`.
- **Supprimés** : aucun. **Moteurs** : inchangés.

## 3. Formules appliquées
- Plus-value latente cumulée_n = valeur vénale_n − prix d'achat (inchangé, moteur).
- Plus-value latente annuelle : An.0 = plus-value latente du moteur (= valeur vénale d'acquisition − prix d'achat) ; An.n = VV_n − VV_(n−1).
- Enrichissement lié à l'exploitation_n = CAF annuelle du moteur (`r.caf`, convention An.0 du moteur conservée ; jamais recalculée ; ≠ CAF cumulée).
- Enrichissement lié à la revalorisation_n = plus-value latente annuelle_n.
- **Enrichissement annuel total généré_n = CAF_n + plus-value latente annuelle_n** (aucun remboursement de capital).
- Cohérence : Σ plus-values annuelles (An.0…n) = plus-value cumulée_n (testé, deux moteurs, valorisation / nulle / dévalorisation).
- **EPN (tableau 2, formule modifiée — §8)** : EPN_n = ENP_n + CAF cumulée_n − Apport à l'investissement − **capital remboursé cumulé_n**, avec capital remboursé cumulé_n = CRD An.0 − CRD An.n. Ancienne formule : EPN_n = ENP_n + CAF cumulée_n − Apport à l'investissement.

## 4. Tests (réellement exécutés)
- `npm ci && npm test` sur extraction propre de l'archive livrée : **1142/1142** (1120 + 22 nouveaux), 0 échec, 0 ignoré. Valeurs attendues calculées à la main.
- Tests du brief : 1-3 (PV An.0 +20 000 / 0 / −10 000, Projection ET Rétrospectif) ; 4 (+4 400) ; 5 (−9 400) ; 6 (+6 400) ; 7 (+3 400) ; 8 (capital 5 000 exclu → +6 400) ; 9 (cumul = somme des annuelles) ; 10 (régression : libellés FR/EN, libellé du glossaire inchangé, 4 KPI, aucun graphique ajouté, moteurs inchangés, suites de non-régression existantes inchangées hors lignes EPN).
- Tests complémentaires : exemple du brief (+20 000, +4 400, +4 488, +4 578) ; somme nulle / négative ; durée de prêt différente → capital remboursé différent mais enrichissement annuel = CAF + PV ; CAF de l'enrichissement = `caf` du moteur (−31 000 Projection / −23 000 Rétrospectif en An.0) ; EPN neutralise le capital ; cohérence EPN = Σ enrichissements annuels (Projection sans mobilier).
- **Tests existants adaptés** (justification dans chaque fichier) : uniquement ceux qui encodaient l'ancienne formule de l'EPN (4 dans `sprintCorrectifPlusValue.test.js`) et la référence de la ligne EPN du prompt (`synthesePrompt*.test.js`).

## 5. Build
`npm run build` : code 0 (avertissement de taille de chunk préexistant).

## 6. Vérifications visuelles / navigateur (Chromium headless, Playwright)
- **Recette Sprint 33 : 103/103 PASS** — Projection et Rétrospectif × FR et EN × cas valorisation (+2 %) et dévalorisation (−3 %, valeurs négatives) + mobile 390 px. Relations vérifiées sur les valeurs **affichées** : plus-value annuelle = VV_n − VV_(n−1) ; An.0 annuelle = cumulée ; cumul = somme des annuelles ; revalorisation du tableau 2 = ligne annuelle du premier tableau ; total = exploitation + revalorisation ; exploitation = variation de la CAF cumulée ; capital remboursé cumulé = CRD An.0 − CRD An.n ; EPN = ENP + CAF cumulée − apport − capital ; **variation de l'EPN d'une année à l'autre = enrichissement annuel total (le capital remboursé n'y entre pas)** ; note capital présente FR/EN ; aucun débordement mobile ; console sans erreur.
- Recette du sprint précédent rejouée et adaptée (ligne « capital remboursé ») : 45/45 PASS.
- Captures dans `recette/sprint33/captures/` (contrôle visuel effectué : rendu cohérent avec le design, valeurs négatives correctement signées).
- **Erreur de recette corrigée (à connaître)** : dans la recette du sprint précédent et au début de celle-ci, les études Rétrospectif étaient initialisées avec des années civiles (« 2027… ») au lieu de l'indexation « 1, 2, 3… » attendue par le moteur, ce qui produisait des valeurs vénales absurdes en Rétrospectif et laissait passer des contrôles purement relationnels. Corrigé dans les deux scripts ; les deux recettes ont été rejouées avec des données valides. Les tests unitaires du moteur n'étaient pas concernés (clés correctes). Piège consigné dans `CONTINUATION_IA.md`.

## 7. Modifications hors périmètre
Aucune modification opportuniste. Conséquences directes de l'arbitrage §8 : valeur du KPI « Enrichissement patrimonial net », ligne du même nom du prompt de synthèse, « Rendement sur apport à l'investissement » (tous dérivés de l'EPN, donc modifiés par la neutralisation du capital remboursé ; ex. An.5 : 130,4 % contre 300,3 % avant).

## 8. Contradiction constatée et arbitrage
- **Règle spécifiée** : le remboursement du capital n'est pas un enrichissement ; il ne doit figurer dans aucune formule d'enrichissement.
- **Règle actuelle découverte** : l'EPN du tableau 2 (correctif précédent) = VNR + CAF cumulée − apport ; la VNR (valeur vénale − CRD) monte quand le CRD baisse et la CAF cumulée ne retranche pas le capital remboursé ⇒ l'EPN intégrait le capital remboursé (écart exact = capital remboursé cumulé : 6 328 / 12 881 / 19 667 / 26 695 € aux An.1–4 de l'exemple).
- **Décision du fondateur** : « les formules d'enrichissement ne doivent pas contenir de remboursement de capital » ⇒ option C appliquée (déduction visible du capital remboursé cumulé). L'ENP (tableau 1, patrimoine net récupérable) reste inchangé : c'est un stock, validé au sprint précédent.

## 9. Réserves et écarts à la spécification
1. **Libellé à valider** : « − Capital remboursé cumulé (investissement, hors enrichissement) » est une proposition (§3C : pas de nomenclature financière sans validation) ; de même les suffixes « (CAF de l'année) » et « (plus-value latente de l'année) » ajoutés aux libellés exigés pour distinguer ces lignes de « Enrichissement lié à l'exploitation (CAF cumulée) » déjà présent dans le tableau 2.
2. **Nommage ambigu non traité** : l'ENP du tableau 1 s'intitule « Enrichissement net patrimonial » alors qu'il mesure un patrimoine net récupérable (stock, qui contient l'effet du CRD par construction). Libellé validé précédemment, non modifié ; renommage éventuel à arbitrer.
3. **An.0 : asymétrie préexistante entre moteurs** : l'enrichissement annuel total An.0 vaut −11 000 € en Projection et −3 000 € en Rétrospectif sur l'exemple (frais d'agence hors charges d'An.0 du moteur Rétrospectif). Convention du moteur respectée, non modifiée.
4. **Mobilier** : EPN_n = Σ enrichissements annuels − valeur du mobilier (payé à l'acquisition, absent de la valeur vénale) ; en Rétrospectif − frais d'agence (point 3). Testé et documenté.
5. **Glossaire** : aucune entrée ajoutée pour « annuelle » / « cumulée » (hors périmètre).
6. **Non rejoués** : recettes d'export HTML du Sprint 29 et de Flux du Sprint 30, impression PDF (seuls les écrans Plus-value, Bien & Financement et les 9–10 onglets du sprint précédent ont été parcourus à ce dernier sprint).
7. Validation fonctionnelle (test d'usage réel) à effectuer par le fondateur.

## 10. Statut final : terminé avec réserves. Sprint suivant non démarré.

## 11. Recette manuelle (Projection, ~5 min)
**Saisie** — *Bien & Financement* : prix d'achat 200 000 € ; valeur vénale estimée à l'acquisition 220 000 € ; frais de notaire 15 000 € ; travaux à l'acquisition 5 000 € ; frais d'agence 8 000 € ; prêt 180 000 € sur 20 ans à 3,5 % (frais de caution 2 000 €, frais de dossier 1 000 €). *Hypothèses* : revalorisation du bien 2 %/an, actualisation 4 %, IS 15 %. *Hypothèses sim.* : loyer initial 1 000 €/mois, revalorisation des loyers 1 %, vacance 0 %, charges 30 % des loyers. Ouvrir l'onglet **Plus-value**.

| Contrôle | An.0 | An.1 | An.2 | An.3 |
|---|---:|---:|---:|---:|
| Valeur vénale | 220 000 | 224 400 | 228 888 | 233 466 |
| **Plus-value latente cumulée** (premier tableau) | +20 000 | +24 400 | +28 888 | +33 466 |
| **Plus-value latente annuelle** (premier tableau) | +20 000 | +4 400 | +4 488 | +4 578 |
| Enrichissement lié à l'exploitation (CAF de l'année, tableau 2) | −31 000 | +2 201 | +2 510 | +2 828 |
| Enrichissement lié à la revalorisation (tableau 2) | +20 000 | +4 400 | +4 488 | +4 578 |
| **Enrichissement annuel total généré** | −11 000 | +6 601 | +6 998 | +7 406 |
| Capital remboursé cumulé (tableau 2, ligne de neutralisation) | — | 6 328 | 12 881 | 19 667 |
| Enrichissement patrimonial net (EPN) | −11 000 | −4 399 | +2 599 | +10 004 |

**À vérifier** : (1) la plus-value annuelle An.n est la différence des deux valeurs vénales consécutives, et la somme des annuelles redonne la cumulée ; (2) total annuel = CAF + plus-value annuelle de la même colonne ; (3) **le capital remboursé n'entre dans aucune ligne d'enrichissement** : d'une année à l'autre, la variation de l'EPN est égale à l'enrichissement annuel total (ex. An.2 − An.1 : 2 599 − (−4 399) = 6 998) ; (4) passer la durée du prêt à 10 ans : le capital remboursé cumulé augmente nettement, la plus-value annuelle ne bouge pas et le total annuel reste = CAF + plus-value ; (5) **dévalorisation** : revalorisation du bien à −3 % et valeur vénale d'acquisition 190 000 € → plus-value annuelle −10 000 (An.0) puis −5 700, −5 529… affichées en rouge avec le signe −, totaux annuels négatifs correctement signés ; (6) basculer FR/EN (libellés « Cumulative unrealized capital gain », « Annual unrealized capital gain », « Operating-generated enrichment », « Property appreciation enrichment », « Total annual enrichment generated ») ; (7) réduire la fenêtre à ~390 px : les tableaux défilent latéralement sans débordement de la page.
*(Les montants de CAF dépendent des autres saisies par défaut ; en cas d'écart, vérifier les relations (1) à (3), qui restent vraies.)*
