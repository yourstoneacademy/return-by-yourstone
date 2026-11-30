// ─── APPLICATION · index ────────────────────────────────────────────────────
// Sprint R-002.C — point d'entrée unique de la couche Application.
// Orchestration uniquement : appelle Domain (R-002.A) + Financial Engine
// (R-002.B), ne contient aucune formule, aucune dépendance React/DOM/
// localStorage/Supabase/Anthropic.

export { createNewEtude, generateBienId } from "./createEtude.js";
export { createRetrospectiveFromProjection } from "./createRetrospectiveFromProjection.js";
export { loadEtudeFromLegacy, toLegacyEntry } from "./loadEtude.js";
export {
  updateInvestissement,
  updateTrajectoire,
  updateParametresAnalyse,
  updateScenario,
  setPeriodeObservee,
  removePeriodeObservee,
  addFinancement,
  updateFinancement,
  removeFinancement,
} from "./updateEtude.js";
export { recalculateEtude } from "./recalculateEtude.js";
export { comparerEtudes, comparerPeriodes, STATUT_COMPARAISON, SOURCE_RETROSPECTIF } from "./comparerEtudes.js";
export {
  postesChargesManquants,
  chargesCourantesAgregeesRetro,
  periodesRetroAvecChargesCourantes,
} from "./chargesCourantesAgregees.js";
export {
  projectionResultsToPeriodes,
  MATRICE_CONVERGENCE_PROJECTION,
  STATUT_CONVERGENCE,
} from "./projectionPeriodes.js";
export { prepareEtudeForUI } from "./prepareForUI.js";
export {
  addToCollection,
  replaceInCollection,
  removeFromCollection,
  resetCollection,
} from "./collection.js";
export {
  buildExportPayload,
  buildSingleEtudeExportPayload,
  parseImportPayload,
  mergeImportedBiens,
  shouldImportProfil,
} from "./importExport.js";
export { createApplication } from "./createApplication.js";
