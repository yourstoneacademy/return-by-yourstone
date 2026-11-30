// ─── UI · signalChargesResultats ────────────────────────────────────────────
// Sprint 16 — fiabilité des résultats de Projection.
//
// Module PUR de la couche UI (aucun React, DOM ni stockage ; AUCUNE formule financière) qui décide :
//   • SI un signal « charges incomplètes » doit accompagner la vue de résultats active ;
//   • QUELS postes le motivent (vides / invalides) ;
//   • QUEL périmètre d'indicateurs est concerné dans cette vue.
//
// La complétude n'est jamais stockée : elle est dérivée à chaque rendu des hypothèses courantes, par
// REUTILISATION de evaluerCompletudeCharges (Sprint 15) — aucune seconde implémentation de la règle.
//
// Périmètre par vue : tracé à partir de computeSimulation (Sprint 14, inchangé). Dépendent des charges :
// charges_exploit, ratio_charges, ebe, rex, rcai, is, resultat_net, caf, cafCumul, ftdi/cf_mensuel, dscr,
// van, tri, tri_avec_revente, enrichissement, rendement_net, re, rf, effet_levier. N'en dépendent PAS :
// loyers (produits), rendement_brut, valeur_venale, plus_value_latente, vnr, crd, intérêts, capital,
// dotation, détail de plus-value imposable. Une vue « contenant au moins un indicateur affecté » reçoit le
// signal ; le texte de périmètre distingue les indicateurs concernés de ceux qui ne le sont pas.

import { evaluerCompletudeCharges } from "./chargesDetaillees.js";

// Vues de résultats d'une Projection (ids de navigation de App.renderContent).
// Toutes contiennent au moins un indicateur dépendant des charges (matrice d'audit du Sprint 16).
// Sprint 34 : septième vue « synthese_resultats » (onglet « Synthèse » : tableau d'enrichissement + point mort) ; « synthese » reste la Synthèse IA.
export const ONGLETS_RESULTATS_PROJECTION = Object.freeze([
  "perf", "flux", "plusvalue", "synthese_resultats", "indicateurs", "graphiques", "synthese",
]);

// Onglet vers lequel le signal renvoie (mécanisme de navigation existant : setActiveTab).
export const ONGLET_HYPOTHESES_PROJECTION = "simhypotheses";

// Clé i18n du texte de périmètre, par vue (indicateurs concernés / non concernés dans CETTE vue).
export const CLE_PERIMETRE_PAR_ONGLET = Object.freeze({
  perf: "chargesSignal.perimetre.perf",
  flux: "chargesSignal.perimetre.flux",
  plusvalue: "chargesSignal.perimetre.plusvalue",
  synthese_resultats: "chargesSignal.perimetre.synthese_resultats",
  indicateurs: "chargesSignal.perimetre.indicateurs",
  graphiques: "chargesSignal.perimetre.graphiques",
  synthese: "chargesSignal.perimetre.synthese",
});

export function estOngletResultatsProjection(tabId) {
  return ONGLETS_RESULTATS_PROJECTION.includes(tabId);
}

// Décision du signal pour la vue active.
//   → null : aucun signal (Rétrospectif, vue hors résultats, modèle legacy, charges complètes).
//   → { onglet, cle perimètre, postesVides, postesInvalides, cibleCta } sinon.
// Règles :
//   • Rétrospectif (isSimulation false) : jamais de signal (la règle de complétude des hypothèses simulées
//     ne s'applique pas aux données comptables réelles).
//   • Modèle legacy au pourcentage (aucune clé détaillée présente) : jamais de signal.
//   • Modèle détaillé complet (cinq valeurs explicites valides, 0 compris) : aucun signal.
//   • Un 0 explicite est une valeur renseignée : il ne déclenche pas le signal à lui seul.
export function signalChargesResultats({ isSimulation, activeTab, simHypotheses }) {
  if (!isSimulation) return null;
  if (!estOngletResultatsProjection(activeTab)) return null;
  const c = evaluerCompletudeCharges(simHypotheses);
  if (!c.avertir) return null;
  return {
    onglet: activeTab,
    clePerimetre: CLE_PERIMETRE_PAR_ONGLET[activeTab],
    postesVides: c.postesVides,
    postesInvalides: c.postesInvalides,
    cibleCta: ONGLET_HYPOTHESES_PROJECTION,
  };
}

// Décision de navigation du CTA : l'onglet cible est toujours Hypothèses de Projection, dans l'étude
// active (aucun changement d'étude, aucune écriture). Isolé pour être testable sans React.
export function cibleNavigationCta(signal) {
  return signal ? signal.cibleCta : null;
}
