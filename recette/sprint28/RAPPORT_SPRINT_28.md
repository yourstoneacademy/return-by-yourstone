# YourStone Return — Rapport de fin de Sprint 28
Performance : année analysée, graphiques modernisés, tableaux 20 ans — Phase A

**Statut recommandé : TERMINÉ AVEC RÉSERVES.** Les trois périmètres sont implémentés et prouvés par des tests et une recette navigateur ; aucun calcul, aucune donnée ni aucun moteur n'est modifié. Les réserves (§8) portent sur des choix de présentation à valider et des limites de test. La validation du sprint relève du fondateur et n'est pas déclarée. Le Sprint 29 n'est pas démarré.

## 1. Entrée et baseline
- Base : `return-app-complet-sprint27.zip`, SHA-256 `0600e745d695230027a1e30785002df8af60c06225670636826e12fc219b4728` (identique à celui du brief, vérifié avant extraction ; extraction dans un dossier vierge).
- Baseline reproduite : `npm ci` code 0, `npm test` **969/969**, `npm run build` code 0 (logs : `reference/`).
- SHA-256 de l'archive finale : communiqué dans le message de livraison (il ne peut pas figurer dans l'archive qu'il identifie).

## 2. Analyse préalable (faits)
- Le moteur Rétrospectif ne fournit pas `cafCumul` en An.0 (inchangé).
- Le graphique CAF cumulée/payback était préparé en ligne dans `TabGraphiques` ; la série tracée = `cafCumul` des années d'exploitation (An.0 exclu) alors que le payback de la Projection part d'An.0 (= − apport) : **différence existante, conservée et documentée** (brief B3).
- En Rétrospectif, le payback n'a pas de résumé textuel (interpolation historique seulement) : comportement conservé.
- Tableau 1 avant : 2 061 px de large pour 1 612 px disponibles à 1920 × 1080 (sidebar déployée), 23 colonnes.
- Aucune contradiction avec le Standard ni ambiguïté métier : aucun STOP. Le brief cite le « Référentiel v5 » ; le Standard fourni est la v8.5 (retenu).

## 3. Implémenté
**A. Année analysée.** Sélecteur natif « Année analysée » (options « 2027 — An.2 »), An.1 par défaut (sinon 1re année disponible), An.0 jamais proposée. Les quatre KPI lisent `results` pour l'année choisie (jamais de recalcul ; `cafCumul` du moteur). Variation = année choisie − année d'exploitation disponible précédente ; aucune en An.1 ni sur la CAF cumulée. Périodes des cartes alignées sur la sélection ; sparklines de An.1 à l'année choisie (CAF cumulée : An.0 inclus) ; bandeau de période = toute la simulation. Courbe sur toute la période avec bande, ligne et pastille « An.7 · 2030 ». Retour automatique à An.1 si l'année n'existe plus. État local, sans persistance.
**B. Graphiques.** Nouveau composant `ChartDashboard` (largeur mesurée, grille discrète, graduations arrondies en k€, légende, points maîtrisés, ligne zéro, aire pour le cumul, repère de point mort, alternative textuelle `role=img`). Utilisé par le graphique EBE/RN/CAF de la Synthèse et par `PaybackBlock` (CAF cumulée — payback), partagé par la Synthèse (sous le premier graphique) et l'onglet Graphiques. `ChartLine` et les autres graphiques sont inchangés. Données du payback : `paybackCourbe.js`, extraction à l'identique ; `calculerPayback` réutilisé sans modification.
**C. Détail comptable.** Tableau 1 : libellé + An.0 + An.1…An.20 + Δ YoY visibles sans défilement à 1920 × 1080. Chiffres tabulaires, colonne des libellés fixe (`sticky`), An.0 distinct, zébrage discret, en-têtes sur une ligne, sparkline de libellé 40 px. Tableau 2 harmonisé. Mêmes lignes (19 + 6), mêmes valeurs.

## 4. Testé (preuve automatique)
- **991/991 tests, 0 ignoré** (969 existants + 22 nouveaux dans `sprint28AnneeAnalysee.test.js`) ; build code 0 (`valide/`).
- Couvre : défaut An.1 / repli / An.0 refusée ; valeurs des quatre KPI = moteur pour chaque année (Projection 12 ans) et en Rétrospectif ; variations (précédente disponible, An.1 sans variation, règles du Sprint 27) ; sparklines tronquées ; période complète ; repli sur changement d'étude ; équivalence stricte de la préparation du payback avec une copie verbatim de l'ancienne logique en ligne (6 cas : atteint, déjà atteint, non atteint, Rétrospectif avec/sans franchissement) ; `payback.js` inchangé ; aucun cumul/formule dans React ; conservation des lignes des tableaux ; format des montants ; i18n FR/EN ; aucune dépendance ajoutée.
- **Adaptation documentée** : 6 tests du Sprint 27 supposaient « dernière année par défaut » ; ils sélectionnent désormais explicitement la dernière année (assertions inchangées). Un test structurel remplace `ChartLine` par `ChartDashboard` pour le graphique de Synthèse.

## 5. Vérifié dans le navigateur (preuve comportementale)
`recette/sprint28/recette28.py` : **58/58**, 0 erreur et 0 avertissement console. Valeurs attendues lues dans le tableau de la même page (issu de `results`), complétées par les tests unitaires. Couvre : sélecteur et libellés, An.1 par défaut, 20 options sans An.0, KPI An.1/7/20 = tableau, variations, sparklines, bande et pastille du graphique, titre exact et repère du graphique payback, alternatives textuelles, payback identique Synthèse/Graphiques, autres graphiques en rendu historique, **critère principal (23 colonnes sans défilement à 1920 × 1080, aucune cellule tronquée)**, 5 résolutions (1920×1080, 1365×900, 1024×768, 390×844, 320×640 : pas de débordement de page, graphiques contenus, sélecteur ≥ 40 px), colonne des libellés fixe au défilement, clavier (deux Tab, flèches, focus visible par outline calculée), Rétrospectif, une/deux années, payback non atteint, anglais.
- Largeur naturelle du tableau 1 à 1920 px (disponible 1 612) : 1 378 (petits montants), 1 531 (650 k€, loyer 4 200 €), 1 607 (2 M€, loyer 12 000 €) — `captures-sprint28/mesure-densite-apres.json`.
- **Non-régression** (code final, `regression/`) : Sprint 21 102/102 ; Sprint 22 en copie adaptée `recette22_s26.py` 70/70 ; Sprint 24 32/32 (FR 1365), 32/32 (EN 1365), 33/33 (FR 390) ; Sprint 25 en copie adaptée 36/36 ; Sprint 26 110/110 et 12/12 EN ; Sprint 20 **49/51** (R8 : vues Performance et Graphiques différentes du Sprint 27, écart voulu ; aucune autre différence). `recette22.py` original échoue de la même façon sur le Sprint 27 (non lié). `recette27.py` rejouée : **46/55** — les 9 écarts (S4, S5, S6, S8, D3, Y2, R2, R3, L1) décrivent l'ancien comportement « dernière année / sparkline à 13 points / variation visible » volontairement remplacé.
- Onglet Graphiques : les seules lignes de texte différentes sont l'axe et la légende du graphique CAF cumulée (`graphiques-diff.txt`).
- `src/engine`, `src/domain`, `src/application`, `src/persistence`, `package*.json` inchangés.

## 6. Vérifié visuellement
Captures réelles avant/après (`captures-sprint28/`, README avec correspondance) : Synthèse An.1 et An.7, deux graphiques, Détail 20 ans 1920 (FR/EN), 1365, 1024, 390, 320, Rétrospectif, onglet Graphiques. Relues à l'œil : 1920 (Synthèse, Détail, payback), 390 (Synthèse, Détail) ; un chevauchement d'étiquettes d'axe sur mobile a été vu et corrigé. Les autres captures n'ont pas toutes été relues une à une.

## 7. Fichiers (inventaire : `inventaire-fichiers.txt`)
Modifiés : `src/Return-v3_57.jsx`, `src/ui/performanceSynthese.js`, `src/ui/__tests__/performanceSynthese.test.js`, `CONTINUATION_IA.md`, `README.md`. Ajoutés : `src/ui/chartsDashboard.jsx`, `src/ui/chartScale.js`, `src/ui/paybackCourbe.js`, `src/ui/__tests__/sprint28AnneeAnalysee.test.js`, `recette/sprint28/`, `RAPPORT_SPRINT_28.md`. Supprimé : `RAPPORT_SPRINT_27.md` à la racine (copie conservée dans `recette/sprint27/`).

## 8. Réserves, écarts et interprétations
1. **Symbole « € » retiré des cellules du tableau 1** (unité annoncée « Montants en euros » au-dessus). Chiffres, arrondi et signe identiques (`eurSansSymbole`, testé). Nécessaire : avec le symbole, le tableau mesurait 2 061 px (≥ 1 812 px même après réduction des marges). **Choix visible à valider.** Le tableau 2 (pourcentages) est inchangé.
2. **Sparklines en An.1** : EBE, Résultat net et CAF n'ont qu'un point (aucune sparkline) ; seule la CAF cumulée en a une (An.0 + An.1). Interprétation stricte de « aucune période future ».
3. **Marge étroite pour les très gros montants** : à 2 M€ le tableau mesure 1 607 px sur 1 612. Mesuré avec la police de repli du navigateur de test (Poppins n'est pas chargée par l'application) ; une autre police système peut décaler de quelques pixels. Au-delà, défilement horizontal propre avec libellés fixes.
4. **320 px** : les marges de l'application laissent 232 px à la carte ; le graphique (~212 px) est lisible mais compact. Le conteneur à défilement interne du Sprint 27 est supprimé (graphique à largeur mesurée).
5. **Payback** : série tracée sans An.0 mais payback de la Projection calculé avec An.0 (conservé, documenté). Repère posé sur la catégorie de l'année de franchissement (historique) ; le mois exact figure dans le texte. L'état « déjà atteint » n'est prouvé qu'en test unitaire (non reproduit dans le navigateur). Rétrospectif : pas de résumé textuel (inchangé).
6. **Changement d'étude** : la règle de repli est prouvée par test unitaire et revue de code ; non rejouée dans le navigateur (l'écran se remonte au changement d'onglet).
7. **Limites de test** : Chromium headless sur serveur de développement ; pas d'appareil réel, ni Safari/Firefox, ni lecteur d'écran ; focus visible vérifié par outline calculée.
8. **Préexistant, non corrigé** : prêts à taux nominal 0 % (ADI sur CRD synthétique) — toujours présent, hors périmètre ; convention de CAF cumulée différente entre Projection et Rétrospectif (signalée à l'écran) ; autres graphiques de l'onglet Graphiques gardent l'ancien rendu.

## 9. Erreurs de processus (transparence)
- Défaut de mon code : `finCivile` (fin de période du bandeau) se calculait sur l'année analysée (« Période 2026 » au lieu de « 2026–2037 ») ; non vu par mes tests, détecté en rejouant `recette27` ; corrigé, test unitaire et contrôle navigateur ajoutés.
- J'ai affirmé à tort que `recette27.py` était absent de l'archive ; elle y est (corrigé dans `CONTINUATION_IA.md`).
- Mes premiers contrôles de recette contenaient des erreurs (libellé ambigu avec les `aria-label`, 19 lignes et non 20, deux boutons avant le sélecteur, fixture Rétrospectif aux années identiques) : corrigés sans toucher au code.
- Les recettes historiques réécrivent quatre fichiers de preuves (captures et résultats des Sprints 20/21) ; ils ont été restaurés à l'identique avant livraison. Les serveurs de développement se sont arrêtés entre certaines commandes et ont été relancés.

## 10. Hors périmètre — propositions (non implémentées)
Infobulle au survol des courbes ; sparkline avec point repère plutôt que tronquée en An.1 ; persistance de l'année analysée ; même rendu pour les autres graphiques de l'onglet Graphiques ; police Poppins réellement chargée (mesures de largeur plus fiables) ; recette22 originale à retirer au profit de la copie adaptée.

## 11. Livrable
`return-app-complet-sprint28.zip` (sans `node_modules` ni `dist`), ce rapport à la racine et dans `recette/sprint28/`, résultats de tests/recettes (`valide/`, `regression/`, `reference/`), captures avant/après, `inventaire-fichiers.txt`, `CONTINUATION_IA.md` mis à jour (sans annonce de validation). Le Sprint 29 n'est pas démarré ; la livraison ne vaut pas validation.
