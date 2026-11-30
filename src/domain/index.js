// ─── DOMAIN · index ─────────────────────────────────────────────────────────
// Sprint R-002.A — point d'entrée unique du module Domain.
// Ré-exporte les contrats pour un import simple : `import { createEtude } from "./domain/index.js"`.

export { MODES, isProjection, isRetrospective, createEtude, validateEtude } from "./etude.js";
export { createInvestissement } from "./investissement.js";
export { createBien, isBienIdValide } from "./bien.js";
export { createAcquisition } from "./acquisition.js";
export { createFinancement, createFinancements } from "./financement.js";
export { REGIME_SCI_IS, createFiscalite } from "./fiscalite.js";
export { createScenario, createRevente, REVENTE_MODES } from "./scenario.js";
export { createObservedData, getPeriode, withPeriode, removePeriode } from "./observedData.js";
export { createPeriode, isAnneeAchat, isAnneeExploitation, CHAMPS_ANNUELS_RETROSPECTIFS } from "./periode.js";
export {
  CHAMP_CAPITAL_REMBOURSE,
  CHAMP_CHARGES_COURANTES_AGREGEES,
  POSTES_CHARGES_COURANTES,
  CHAMPS_ANNUELS,
  CHAMPS_ANNUELS_CONVERGENTS,
  CHAMPS_ANNUELS_LEGACY,
  STATUT_CHAMP_ANNUEL,
  DISPONIBILITE_PROJECTION,
  MATRICE_CANONIQUE_CHAMPS_ANNUELS,
  DERIVES,
  CHAMPS_COMPARABLES,
  estChampComparable,
  estChampDerive,
} from "./champsAnnuels.js";
export { createTrajectoire, anneeCalendaire } from "./trajectoire.js";
export { createParametresAnalyse } from "./parametresAnalyse.js";
