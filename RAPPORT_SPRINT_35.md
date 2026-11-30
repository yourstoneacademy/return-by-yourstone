# RAPPORT — Sprint 35 : Plus-value, sous-onglets Synthèse et Détail comptable (Return by YourStone)

Statut : **LIVRÉ POUR RECETTE — NON VALIDÉ PAR LE FONDATEUR.** La recette utilisateur finale reste à réaliser (§9). **Aucun sprint suivant n'a été démarré.**
Base : `return-app-sprint34.zip` (mon livrable du Sprint 34). **Aucune formule, aucun moteur (Projection / Rétrospectif), aucune règle financière modifiés.**

## 0. Références et arbitrage
- Brief Sprint 35 : lu en entier. Code des Détails comptables de Performance et de Flux : lu (styles denses, colonne des libellés fixe, `overflowX:auto`, An.0 distinct).
- **Référentiel YourStone v5 : NON accessible dans cette session** (aucun document joint) ; il n'a pas été consulté.
- **STOP appliqué (§B1)** : le brief demande de « conserver » 4 KPI dont « Enrichissement net patrimonial (ENP) », alors que le 4ᵉ KPI existant est l'**EPN** (« Enrichissement patrimonial net »). Avec l'impôt de revente à 0 €, l'ENP = la VNR : afficher l'ENP aurait dupliqué le KPI VNR. **Arbitrage du fondateur : garder le KPI existant (EPN).** Appliqué ; aucun KPI modifié. L'ENP reste visible dans le tableau (ligne 10).

## 1. Résumé des modifications
1. **Sous-onglets** dans Plus-value : « Synthèse » (par défaut) et « Détail comptable », contrôle segmenté identique à Performance et Flux.
2. **Synthèse** : contenu d'origine conservé à l'identique (4 KPI, tableau « Évolution de la valeur patrimoniale » à 10 lignes, notes ENP / impôt, avertissement fiscalité).
3. **Détail comptable** : tableau compact des mêmes 10 lignes dans le même ordre, An.0 → An.N en colonnes, alimenté par les mêmes données ; palier de densité automatique pour afficher 20 années sans défilement horizontal sur desktop.
4. **Export HTML** : la vue affichée est publiée et reprise en sous-titre du document (comme Performance / Flux).

## 2. Fichiers
- **Créés** : `src/ui/plusValueLignes.js` (lecture des 10 lignes, aucune formule) ; `src/ui/__tests__/sprint35.test.js` ; `recette/recette35.py` ; ce rapport.
- **Modifiés** : `src/Return-v3_57.jsx` (composant `DetailPatrimonial`, `TabPlusValue`, 2 libellés i18n `pv.view_group_label` + import, sous-titre d'export) ; `src/ui/__tests__/sprint30FluxSynthese.test.js` (adaptation justifiée, §6) ; `src/ui/__tests__/sprint34.test.js` (fixture, §6) ; `CONTINUATION_IA.md`, `README.md`.
- **Comparés à la base Sprint 34 par diff** : fonctions `TabPerformance`, `TabFlux`, `TabSyntheseResultats` (Synthèse Sprint 34), `TableauEnrichissementPatrimonial`, `TabSynthese` (Synthèse IA), `TabIndicateurs`, `TabGraphiques`, `PaybackBlock` : **identiques octet pour octet** ; dossiers `engine`, `domain`, `application`, `persistence` : identiques ; seul `src/ui/plusValueLignes.js` est ajouté dans `ui`.

## 3. Sous-onglets Plus-value
`vue` = état local (aucune persistance), « synthese » par défaut ; libellés réutilisés (`perf.view_synthese`, `perf.view_detail`) ; mêmes styles actif/inactif, hauteur tactile 40 px, `aria-pressed`. Comme pour Performance et Flux, quitter l'onglet Plus-value puis y revenir remet la Synthèse (le composant se remonte) ; la bascule entre sous-onglets ne touche à aucune donnée d'étude.

## 4. Détail comptable
- Lignes : Valeur vénale · Prix d'achat (réf.) · Plus-value latente annuelle · cumulée · Revalorisation cumulée (%) · CRD · Capital remboursé cumulé · VNR · Impôt de revente · ENP — mêmes clés i18n que la Synthèse, mêmes couleurs et types de lignes (standard / sous-ligne / total).
- Années : colonnes An.0 … An.N réellement disponibles (jamais d'année inventée, pas de pagination, pas de plafond à 20 : testé avec 2, 6, 20, 21 colonnes) ; An.0 avec le traitement distinctif des autres Détails (en-tête sombre, fond rosé).
- Format : montants sans symbole « € » + « Montants en euros » au-dessus (comme Performance / Flux), signe « + » des plus-values, « − » des négatifs (convention de l'application), « — » si valeur absente.
- Cohérence (§D) : `valeursLignesPatrimoine` lit les mêmes `results` et `calculerTableauxPlusValue` que la Synthèse ; elle ne contient aucune formule (testé). **Réserve** : les cellules de la Synthèse et du Détail sont deux rendus d'une même donnée ; leur identité est garantie par tests (pure + navigateur), pas par un code de rendu unique, pour ne pas modifier la Synthèse.

## 5. Méthode d'affichage des 20 années
Trois paliers de densité essayés dans l'ordre : 12 px / padding 5 / libellés 200 px (= densité standard de Performance et Flux) → 11 px / 3 / 168 px → 10,5 px / 2 / 150 px (10,5 px = taille des en-têtes de Performance / Flux ; jamais en dessous). Le palier est choisi par **mesure réelle** (`scrollWidth ≤ clientWidth` du conteneur), recalculé au redimensionnement et quand les données changent. Mobile et largeur < 700 px : densité standard + défilement horizontal avec colonne des libellés fixe (mécanisme existant).

**Mesures réelles (20 années An.0–An.19, Projection, navigateur Chromium)** :
| Viewport | Menu | Largeur utile | Palier | Défilement horizontal |
|---|---|---|---|---|
| 1920 px | ouvert | 1612 px | 0 (12 px) | non |
| 1536 px | ouvert | 1228 px | 1 (11 px) | non |
| 1440 px | ouvert | 1132 px | 2 (10,5 px) | non |
| 1366 px | réduit | 1218 px | 1 | non |
| 1280 px | réduit | 1132 px | 2 | non |
| 1366 px | **ouvert** | 1058 px (besoin 1076) | 2 | **oui (repli)** |
| 1280 px | **ouvert** | 972 px (besoin 1076) | 2 | **oui (repli)** |
Pour comparaison, les Détails de Performance et Flux (densité standard) débordent à 1280 et 1440 px avec 20 années (1288 / 1313 px nécessaires) ; ils ne tiennent qu'à ~1920 px.

## 6. Tests exécutés
**Tests automatisés (`node --test`)** : 1158 → **1172/1172**, 0 échec, 0 ignoré (14 nouveaux, `sprint35.test.js`), rejoués sur extraction propre (§7). Couverture des 20 tests demandés : 1-3 (sous-onglets, structure), 4-6 (KPI, 10 lignes, ordre), 7-8 (valeurs Détail = moteur / tableaux, 20 années), 9 (moins de 20 années, Projection et Rétrospectif), 10-12 (positif, nul, négatif avec VNR / ENP négatifs), 13 (format, absence de troncature dans le code), 14 (paliers), 17-20 (structures conservées, moteurs non référencés). Les tests 14-16 / 13 visuels sont dans le navigateur (ci-dessous).
- **Limite honnête** : plusieurs tests vérifient la structure du JSX plutôt qu'un rendu ; le rendu est couvert par le navigateur.
- **Tests existants adaptés** : `sprint30FluxSynthese.test.js` (G2) — Plus-value rejoint Performance et Flux dans le sous-titre d'export et publie son état (commentaire « ADAPTATION JUSTIFIÉE ») ; `sprint34.test.js` — fixture corrigée (voir ci-dessous), aucune valeur attendue changée.
- **Défaut de fixture trouvé et corrigé** : mes fixtures de test des Sprints 34 et 35 passaient le prêt à plat dans `bien`, que le moteur ignore (il lit `bien.prets`) → CRD = 0 partout, ce qui affaiblissait les contrôles VNR / capital remboursé. Corrigé (les tests Sprint 34 restent verts avec un vrai prêt). Les contrôles navigateur du Sprint 34 utilisaient déjà `prets`.
- **Build production** : OK.

**Tests techniques navigateur (`recette/recette35.py`, Chromium / Playwright sur le build) : 46/46.** Ouverture sur Synthèse ; 4 KPI ; 10 lignes dans l'ordre (Synthèse et Détail) ; navigation aller-retour avec valeurs intactes ; **20 colonnes An.0–An.19 sans défilement à 1440 px**, sans troncature (aucune cellule débordante), police ≥ 10,5 px ; **identité cellule par cellule Synthèse ↔ Détail** (10 lignes × toutes les années) pour les cas positif, nul et négatif ; cas 1, 5, 20 et 21 années ; Rétrospectif ; 1920 / 1536 / 1366 / 1280 px (§5) ; tablette 820 × 1180 et mobile 390 × 844 (densité standard, défilement du tableau seul, colonne des libellés fixe, pas de débordement de page) ; anglais ; export HTML de la vue Détail (sous-titre, 10 libellés, An.19) ; largeurs des Détails Performance et Flux identiques à la base ; Synthèse Sprint 34 et Synthèse IA toujours accessibles ; 0 erreur console. J'ai regardé les captures desktop, négatif, mobile.

## 7. Vérification de l'archive livrée
Extraction propre d'une archive équivalente (hors ce rapport, ajouté ensuite) : `npm ci`, `npm test` → **1172/1172, 0 échec, 0 ignoré** ; `npm run build` → **OK**. Exécuté réellement.

## 8. Non-régression
Moteurs et calculs : inchangés (diff vide sur engine / domain / application / persistence ; 1142 tests historiques + 16 du Sprint 34 verts). Performance, Flux, Synthèse (Sprint 34), Synthèse IA : code identique à la base (diff) et comportement vérifié dans le navigateur.

## 9. Éléments NON testés / à valider par le fondateur
- **Recette manuelle réelle : non effectuée.** Rien n'est déclaré « validé ».
- **Export PDF / impression** : non testés ; seul l'export HTML (vue Détail) a été exécuté. L'impression du tableau de 20 colonnes n'a pas été vérifiée visuellement. Non rejoué en anglais ni en Rétrospectif.
- **Tablette / mobile** : émulation de viewport dans Chromium uniquement (pas d'appareil réel, pas de tactile, pas de Safari / Firefox).
- **Écrans 1280-1366 px avec menu ouvert** : 20 années ne tiennent pas sans défilement (voir §5) — voir réserve 1.
- Montants ≥ 1 000 000 € (colonnes plus larges) : non testés en navigateur ; le repli par défilement s'applique.
- Accessibilité (lecteur d'écran, axe) du nouveau contrôle : non rejouée.
- Référentiel v5 non consulté (§0).

## 10. Écarts, choix et réserves
1. **« 20 années sans défilement sur desktop »** : atteint à partir de **1440 px de viewport menu ouvert** (ou 1280 px menu réduit) et en densité standard à ~1920 px ; en dessous, défilement horizontal de repli. Le brief ne définit pas la largeur « desktop standard » et interdit de réduire la police au point de nuire à la lisibilité ; j'ai fixé un plancher à 10,5 px. Si le fondateur vise 1366 / 1280 px menu ouvert, il faut arbitrer (police < 10,5 px, ou réduire d'office le menu, ou autre).
2. **KPI** : EPN conservé (arbitrage §0).
3. **Pas de sélecteur d'année** ajouté sur Plus-value (le brief conditionne la cohérence des KPI à un sélecteur « existant » dans Plus-value, qui n'en a pas ; ajouter un sélecteur aurait été une fonctionnalité non demandée). Les KPI continuent de lire la dernière année d'exploitation. À proposer séparément si souhaité.
4. **Notes ENP / impôt** : présentes dans les deux vues (informations utiles à la lecture, non supprimées) ; l'avertissement fiscalité reste affiché sous les deux vues.
5. **Densité** : les Détails de Performance et Flux ne sont pas touchés (hors périmètre) alors qu'ils débordent à 1440 px avec 20 années ; harmoniser leur densité serait un sprint séparé.
6. **Retour sur Plus-value** : la vue repart sur Synthèse (comportement identique à Performance / Flux).
