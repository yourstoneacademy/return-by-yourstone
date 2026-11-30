// ─── FINANCIAL ENGINE · index ───────────────────────────────────────────────
// Sprint R-002.B — point d'entrée unique du Financial Engine.
// Indépendant de React/DOM/localStorage/Supabase — reçoit des données,
// retourne des résultats calculés (cf. contraintes du sprint).

export { parseNum } from "./parseNum.js";
export { calcTRI } from "./calcTRI.js";
export { buildAmortissement } from "./buildAmortissement.js";
export { coutTotalAcquisition, detailCoutAcquisition } from "./coutAcquisition.js";
export { detailApport, decompositionApport, detailInvestissementAn0, apportInvestissement, fraisBancairesTotal, capitalEmprunteTotal } from "./apport.js";
export { COMPOSANTS_AMORT_DEFAUT, composantsAmortDefaut, normaliserComposants, dotationComposant, dotationTotaleAnnee, planAmortissements } from "./amortissements.js";
export { imputerDeficits } from "./deficitsReportables.js";
export { TAUX_IS_NORMAL, baremeISRevente, impotBaremeIS, valeurOrigineImmobilisee, amortCumulesParAnnee, fiscaliteRevente } from "./impotRevente.js";
export { dotationSaisieExplicite, resoudreDotationAnnuelle } from "./dotationAmort.js";
export { crdDebutParAnnee, adiAnneePret, adiTotalPret } from "./adiCrd.js";
export { computeAllYears } from "./computeAllYears.js";
export { computeSimulation } from "./computeSimulation.js";
export { detectAnomalies } from "./detectAnomalies.js";
export { interpreterIS, determinerIS, anneesISInvalides, STATUT_IS, FORME_NOMBRE_VALIDE } from "./interpreterIS.js";
export { ETAT_CALCUL, etatCalculRetrospectif, calculerRetrospectif } from "./calculRetrospectif.js";
