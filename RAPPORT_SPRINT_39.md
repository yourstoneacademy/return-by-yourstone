# Rapport Sprint 39 — Déficits reportables (Performance / Détail comptable)

Base : archive Sprint 38 (return-app-sprint38.zip).

## Modifications
- **engine/deficitsReportables.js** (nouveau) : `imputerDeficits(rcai, déficitDébut)` → début, généré, imputé, base taxable IS, fin. RCAI lu tel quel (jamais recalculé).
- **Projection** (`computeSimulation`) : déficit dès l'An.0 ; l'IS = barème existant (`calculIs`, paramètres Hypothèses simulation inchangés) appliqué à la **base taxable après imputation**. Résultat net, CAF, flux en découlent sans autre changement (aucune double déduction : résultat net = RCAI − IS).
- **Rétrospectif** (`computeAllYears`) : même mécanisme ; l'IS **théorique** (estimé) utilise la base taxable ; l'IS **saisi** reste prioritaire, 0 € explicite compris (`determinerIS` inchangé). Le stock de déficits suit le RCAI même quand l'IS est saisi.
- **Performance → Détail comptable** : six lignes sous le RCAI, dans l'ordre du brief : Déficit reportable (début), Déficit généré, Déficit imputé, Base taxable IS (après imputation), IS (existant), Déficit reportable (fin). Libellés FR/EN.
- **Formulaire Comptabilité (Rétrospectif)** : l'estimation d'IS affichée utilise la même base taxable (stock lu dans les résultats du moteur).

## Fichiers modifiés
src/engine/deficitsReportables.js (nouveau), src/engine/index.js, src/engine/computeSimulation.js, src/engine/computeAllYears.js, src/Return-v3_57.jsx, src/engine/__tests__/sprint39.test.js (nouveau), src/engine/__tests__/fixtures/referenceSprint39.json (nouveau) ;
tests adaptés (références antérieures) : nonRegressionN7, sprint32, comparerEtudes, completudeRetrospectif, synthesePromptRetro, sprint37 (une ligne).

## Tests
- `npm test` : 1231 / 1231 OK ; `vite build` OK.
- sprint39.test.js : exemple du §5 (An.0…An.4) ; Projection (déficit dès An.0, base nulle tant qu'un déficit subsiste, IS sur le surplus, résultat net/CAF sans double comptage) ; Rétrospectif (IS estimé sur base taxable, IS saisi et 0 € préservés) ; présence et ordre des lignes.
- Non exécuté : contrôle visuel dans un navigateur.

## Non modifié
Onglet Plus-value (calculs, VNC, impôt de revente : fichiers `impotRevente.js`, `plusValue*.js` intacts), hypothèses fiscales, formule du barème IS, RCAI, TRI (formule `calcTRI`).

## Réserves
1. **Effets indirects voulus** : l'IS étant plus faible les premières années, résultat net, CAF, CAF cumulée, FTDi, VAN, TRI et l'enrichissement affiché en Plus-value évoluent en conséquence (leurs formules sont inchangées). Les tests de non-régression historiques sont comparés hors ces grandeurs ; les nouvelles valeurs complètes sont figées dans referenceSprint39.json.
2. En Rétrospectif, le barème de l'IS estimé reste celui de Régime fiscal (pas de Hypothèses simulation dans ce mode), comme avant.
3. Ancienne note de l'infobulle RCAI (« déficit reportable ») désormais réellement appliquée ; le texte de l'infobulle IS (formule sur RCAI) n'a pas été réécrit.
4. Aucun plafonnement de l'imputation (pas de limite 1 M€ / 50 %) : le brief demande une absorption intégrale.
