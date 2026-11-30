# Rapport Sprint 41 — Bien & Financement : nouvelle architecture Synthèse / Détail & paramètres

Base : return-app-sprint40.zip (SHA-256 65f39bd4b26a18cc5a3fd2cb69e438675a9190be585b53c61b954d21604474b4), version v3.57 inchangée.
Statut recommandé : **TERMINÉ AVEC RÉSERVES** (validation fonctionnelle du fondateur en attente ; voir §6). Sprint 42 non démarré.

## 1. Changements
- Onglet Bien & Financement : contrôle segmenté à deux sous-vues, **Synthèse** (par défaut à chaque ouverture) et **Détail & paramètres** — même composant visuel que Plus-value / Performance / Flux (pas de nouvel onglet de navigation, cibles ≥ 40 px). La sous-vue est un état local : rien n'est ajouté aux données du bien ni à la persistance.
- **Synthèse** : un indicateur principal (Coût total d'acquisition) puis trois indicateurs (Total emprunté, Apport personnel calculé, Mensualité crédit + ADI), un bloc « Lecture de l'opération » (4 phrases courtes reprenant uniquement les valeurs affichées, aucune notion nouvelle), un lien vers le Détail. Aucun champ de saisie, aucun graphique. État vide : « — » et message d'invitation.
- **Détail & paramètres** : 100 % des saisies et indicateurs existants, organisés en 5 blocs distincts : Identité du bien · Acquisition · Financement (prêts, ajout/suppression inchangés, indicateurs par prêt inchangés) · **Indicateurs calculés du financement** (le bloc multi-prêts existant — Total emprunté, Frais bancaires, Apport calculé, Taux d'apport, Total intérêts — désormais sous un titre de section propre, avec la formule d'apport et l'avertissement existants) · Récapitulatif de l'opération (conservé tel quel).
- Origine des valeurs de la Synthèse : coût total = `coutTotalAcquisition` ; total emprunté = somme déjà utilisée par le bloc du détail ; apport = `detailApport(bien).brut` (engine/apport.js) ; **mensualité crédit + ADI** = somme, sur les prêts, de la « Mensualité ADI incluse » déjà calculée par prêt (voir §6, réserve 1).
- Libellés financiers existants non renommés ; nouvelles clés FR/EN uniquement (`tabbien.view_*`, `tabbien.syn_*`, `tabbien.section_indicateurs_fin`).

## 2. Fichiers
- Créés : `src/ui/bienFinancementSynthese.js`, `src/ui/__tests__/sprint41.test.js`, `recette/sprint41/recette41.py`, `recette/sprint41/captures41.py`, `recette/sprint41/captures/` (4 PNG), ce rapport.
- Modifiés : `src/Return-v3_57.jsx` (import, clés FR/EN, composant `TabBien` uniquement), `CONTINUATION_IA.md`.
- Aucun test existant modifié. Non modifiés : `src/engine`, `domain`, `application`, `persistence`, `PretCard`, autres onglets.

## 3. Tests
- `npm test` : **1247 / 1247** (1239 + 8 nouveaux) ; `npm run build` : OK.
- Navigateur réel (Chromium, `recette/sprint41/recette41.py`, comparaison à l'archive Sprint 40 servie en parallèle) : **42 / 42**, Projection et Rétrospectif, scénario 2 prêts (190 000 € empruntés, coût 231 000 €, apport 44 400 €, mensualité 1 275 €/mois) :
  - Synthèse par défaut ; bascule Synthèse ↔ Détail ; aucun champ dans la Synthèse ;
  - coût, total emprunté et apport de la Synthèse = valeurs du Détail et de l'ancien écran ; mensualité = somme des mensualités ADI incluses affichées par prêt ;
  - Détail : **mêmes 26 champs et mêmes valeurs, texte identique à l'ancien écran** hors boutons de bascule et titre de la section 4 ;
  - ajout d'un 3e prêt + modification de ses paramètres → Synthèse mise à jour (210 000 €, apport 24 400 €, mensualité 1 469 €/mois, coût inchangé) ; données enregistrées et restaurées après rechargement, Synthèse de nouveau par défaut ;
  - desktop, tablette 820 px, mobile 390 px : aucun débordement horizontal ; 0 erreur console ;
  - non-régression : texte identique avant/après pour Régime Fiscal, Performance, Flux de trésorerie, Plus-value, Synthèse, Indicateurs financiers.
- Captures : `recette/sprint41/captures/` — `synthese_desktop`, `synthese_mobile`, `detail_desktop`, `detail_mobile`.

## 4. Confirmation
Aucun calcul, règle métier, paramètre, valeur par défaut, comportement de prêt, moteur, modèle de données ni persistance existant n'a été modifié. Aucune formule financière n'a été changée ; la seule valeur nouvelle est la somme des mensualités par prêt (addition de valeurs déjà calculées).

## 5. Version
v3.57 conservée (aucun changement arbitraire).

## 6. Réserves
1. **Mensualité crédit + ADI** : aucune source agrégée n'existait (la mensualité n'était calculée que par prêt, dans `PretCard`). Le module pur `bienFinancementSynthese.js` reprend l'expression de `PretCard` mot pour mot et l'additionne ; un test contrôle l'identité des expressions. Si la formule de `PretCard` évolue un jour, les deux endroits devront évoluer ensemble — à régler en extrayant une source unique dans un sprint dédié (non fait ici : refactorisation hors périmètre).
2. **Analyse vide** : à la création d'une analyse, Bien & Financement s'ouvre sur une Synthèse en « — » ; l'utilisateur doit passer par Détail & paramètres pour saisir (un message et un lien l'y invitent). Conforme au brief (Synthèse toujours par défaut) ; à arbitrer si l'on préfère ouvrir le Détail tant que rien n'est saisi.
3. Les indicateurs par prêt (mensualités, coûts, TEG) restent dans chaque carte de prêt : la section 4 ne reprend que le bloc multi-prêts existant, pour ne rien déplacer ni modifier. Le TEG s'affiche « — (saisir ADI et frais) » dans le scénario de recette : comportement existant, identique à l'archive Sprint 40.
4. Le bloc d'étapes « Démarrage guidé » reste affiché au-dessus de la bascule (inchangé).
5. Recette manuelle, impression PDF, Safari/Firefox, appareils réels : non effectués.
