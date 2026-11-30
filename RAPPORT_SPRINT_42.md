# Rapport Sprint 42 — Correction du calcul de mensualité d'un prêt à taux 0 %

Base : return-app-sprint41.zip (SHA-256 b0c98b6af0b5f534d2e473ed908b08df98f2e650f2525d589d1483b3b44e47aa), version v3.57 inchangée.
Statut recommandé : **TECHNIQUEMENT TERMINÉ AVEC RÉSERVES** (deux anomalies connexes documentées à part, non corrigées, conformément au brief). Sprint 43 non démarré.

## 1. Correction appliquée
- Cause : la formule d'amortissement, recopiée à 3 endroits (carte de prêt `PretCard`, total des intérêts de `TabBien`, module de la Synthèse), était gardée par `(capital && taux mensuel && durée)` : à taux 0 elle retournait 0.
- Correction : une **source unique** `mensualiteCapital(capital, tauxAnnuel, dureeAns)` dans `src/ui/bienFinancementSynthese.js` (mutualisation limitée à ce seul calcul), lue par les trois endroits :
  - taux ≠ 0 : formule d'amortissement **strictement inchangée** (identité bit à bit vérifiée sur plus de 500 combinaisons) ;
  - taux = 0 : capital ÷ nombre de mensualités (40 000 € / 120 = 333,33 €) ;
  - capital ou durée absents/nuls : 0, comme avant (jamais NaN ni Infinity) ;
  - **taux absent (champ vide ou non numérique) : 0, comme avant** — la saisie « 0 » (prêt à 0 %) et le champ vide sont distingués par `tauxSaisi`, car `parseNum` renvoie 0 dans les deux cas et un prêt dont le taux n'est pas encore saisi ne doit pas passer pour un prêt à 0 %.
- ADI : règle inchangée (capital initial × taux ADI ÷ 12 pour la mensualité ; ADI sur capital restant dû pour le coût cumulé).
- Deux ajustements strictement liés, pour qu'un prêt à 0 % n'affiche ni intérêt parasite ni total d'intérêts faux : (a) « Coût total hors assurance » d'un prêt à 0 % = 0 exact (sans bruit d'arrondi de capital ÷ n × n), affiché « — » ; (b) dans le total des intérêts, un prêt à 0 % contribue 0 (avant : − capital, ce qui faussait le total dès qu'un autre prêt existait). Expressions des taux ≠ 0 inchangées.

## 2. Fichiers
- Modifiés : `src/ui/bienFinancementSynthese.js` (ajout `mensualiteCapital`, `tauxSaisi`), `src/Return-v3_57.jsx` (import ; 3 lignes dans `PretCard` — `mens`, `coutHorsAdi` — et 3 lignes dans le total des intérêts de `TabBien`), `CONTINUATION_IA.md`.
- Test existant adapté : `sprint41.test.js` Test 1 (« ADAPTATION JUSTIFIÉE (Sprint 42) » : les assertions de texte source de l'ancienne formule copiée sont remplacées par l'identité de source unique).
- Créés : `src/ui/__tests__/sprint42.test.js`, `recette/sprint42/recette42.py`, `recette/sprint42/captures/` (2 PNG), ce rapport.
- Non modifiés : `src/engine/*` (dont `buildAmortissement`, `adiCrd`, `detectAnomalies`), domaine, application, persistance, interface Synthèse / Détail, libellés, autres onglets.

## 3. Tests
- **Réussis** : `npm test` **1254 / 1254** (1247 + 7 nouveaux) ; `npm run build` OK ; recette navigateur réel **35 / 35** (Projection et Rétrospectif, comparaison à l'archive Sprint 41 servie en parallèle).
- **Échoués** : aucun. **Non exécutés / bloqués** : recette manuelle, impression, Safari/Firefox, appareils réels.
- Cas 1 (40 000 €, 10 ans, 0 %, ADI 0) : mensualité 333,33 / ADI 0 / total 333,33 — carte et Synthèse « 333 €/mois » (le format monétaire existant arrondit à l'euro ; la valeur calculée est 333,333…). **Avant correctif (archive Sprint 41) : « — ».**
- Cas 2 (0 % + ADI 0,3 %) : 333,33 + 10,00 = 343,33 ; carte « hors ADI 333 € », « ADI incluse 343 € » ; ADI cumulée inchangée (660 €).
- Cas 3 (3,5 % et grille de taux/capitaux/durées) : identique bit à bit à l'ancienne formule ; 150 000 € à 3,5 % sur 20 ans = 869,94 €/mois ; scénario à deux prêts à taux positifs : **Synthèse et Détail strictement identiques avant/après**.
- Cas 4 (3,5 % + 0 %) : Synthèse 1 241 €/mois (907,44 + 333,33) = somme des mensualités des cartes ; avant : 907 €/mois. Total des intérêts = 58 786 € (prêt à taux positif seul).
- Cas 5 : capital absent/nul, durée absente/nulle/négative, taux vide, taux non numérique, capital négatif, valeurs extrêmes → 0 comme avant, jamais NaN/Infinity ; durée valide + taux 0 → capital ÷ n ; aucune erreur console. Saisie en direct : 3,5 % → 396 €/mois, 0 → 333 €/mois, champ vidé → « — ».
- Captures : `recette/sprint42/captures/synthese_taux_zero.png` (prêt à 0 %), `synthese_plusieurs_prets.png` (3,5 % + 0 %).

## 4. Confirmation
Aucune règle métier, aucun autre calcul, aucune autre fonctionnalité, aucun libellé, aucune donnée persistée ni valeur par défaut n'a été modifié volontairement. Les prêts à taux ≠ 0 produisent exactement les mêmes résultats qu'avant.

## 5. Anomalies découvertes, NON corrigées (à arbitrer)
1. **[Élevée] Le moteur ignore les prêts à 0 %.** `buildAmortissement` retourne un échéancier vide quand le taux est nul : pour un prêt à 0 %, le moteur donne capital remboursé = 0, CRD = 0, annuité = 0, DSCR indéfini (mesuré : 40 000 € / 10 ans, 0 % → 0 ; à 0,01 % → ≈ 3 998 € de capital et ≈ 4 002 € d'annuité par an). Conséquence visible : la mensualité de la Synthèse et des cartes (333 €/mois) est désormais correcte, mais **n'est pas cohérente avec Flux de trésorerie, CAF/DSCR et capital restant dû**, qui continuent d'ignorer le remboursement de ces prêts (limite déjà signalée dans les commentaires de `adiCrd.js`, Sprint 25). Hors périmètre (moteur financier global) ; un sprint dédié est recommandé.
2. **[Moyenne] Alerte « Prêt n : taux d'intérêt manquant » (niveau erreur)** déclenchée par un prêt à 0 % saisi volontairement (`detectAnomalies`, test `!taux`), avec le message « Un taux à 0 % fausse tous les calculs de charges financières » : ce message est cohérent avec l'anomalie 1, mais incorrect pour un prêt réellement sans intérêt (visible sur les captures : pastille « 1 erreur »). Non modifié : règle d'alerte hors périmètre ; à traiter avec l'anomalie 1.
3. **[Faible] TEG** : un prêt à 0 % sans ADI avec frais de dossier/caution affiche « — » (le calcul itératif ne converge pas vers un taux positif) ; comportement du TEG non modifié.
4. **[Faible] Total des intérêts avec un prêt dont le taux est vide** : ce prêt retranche encore son capital du total (comportement antérieur conservé, cas « taux absent » préservé volontairement).

## 6. Réserves
- Affichage monétaire arrondi à l'euro : 333,33 € s'affiche « 333 € » (formatage existant non modifié).
- Un prêt dont le taux est vide reste à 0 de mensualité (comportement existant) ; seul le « 0 » explicitement saisi est traité comme un prêt à 0 %.
