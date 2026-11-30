// ─── APPLICATION · recalculateEtude ─────────────────────────────────────────
// Sprint R-002.C. Cas d'utilisation central : recalcul d'une Étude.
//
// Orchestration stricte : Application appelle le Domain (adaptateur, pour
// obtenir la forme attendue par le moteur) puis le Financial Engine
// (R-002.B). Elle NE CONTIENT AUCUNE FORMULE — voir src/engine pour les
// calculs, seule référence.
//
// Comportement reproduit à l'identique de Return-v3_57.jsx (App(), lignes
// ~8724-8734) :
//   - Projection  -> computeSimulation(bien, simHypotheses, hypotheses)
//   - Rétrospectif-> computeAllYears(bien, periodes, hypotheses)
//   - detectAnomalies(bien, periodes, hypotheses, results) est appelée dans
//     LES DEUX CAS (en Projection `periodes` vaut [] : aucune année saisie ;
//     ce n'est pas un test conditionnel sur le mode — ne pas "corriger" ce
//     qui n'est pas un bug : comportement préservé tel quel).
//
// R-002.N3/N4/N5 : les moteurs reçoivent directement les périodes
// (etude.observedData.periodes) et les entrées préparées par
// domain/adapters/engineInputs.js. Aucune conversion de l'Étude vers une
// entrée legacy complète n'est effectuée ici.
//
// Les résultats retournés ne sont PAS écrits dans l'Étude (le résultat
// calculé n'est pas la source de vérité persistée, cf. R-002.A) : c'est à
// l'appelant (UI / futur Repository) de décider quoi en faire.

import { engineInputsFromEtude } from "../domain/adapters/engineInputs.js";
import { isProjection } from "../domain/index.js";
import { projectionResultsToPeriodes } from "./projectionPeriodes.js";
import { computeAllYears, computeSimulation, detectAnomalies, etatCalculRetrospectif, ETAT_CALCUL } from "../engine/index.js";

export function recalculateEtude(etude) {
  // R-002.N5 : entrées moteur préparées directement depuis l'Étude Domain
  // (plus de conversion vers une entrée legacy complète).
  const { bien, hypotheses, simHypotheses, periodes } = engineInputsFromEtude(etude);

  const results = isProjection(etude)
    ? computeSimulation(bien, simHypotheses, hypotheses)
    : computeAllYears(bien, periodes, hypotheses);

  const anomalies = detectAnomalies(bien, periodes, hypotheses, results);

  // R-002.N6 : représentation annuelle canonique (Periode[]) du résultat de
  // Projection, additive et rétrocompatible. null en Rétrospectif (les périodes
  // y sont l'entrée observée : etude.observedData.periodes).
  const periodesProjetees = isProjection(etude)
    ? projectionResultsToPeriodes(results, simHypotheses)
    : null;

  // Sprint 20 : état de calcul explicite (additif). Projection : toujours « calcule » (l'IS saisi ne la concerne pas).
  const calcul = isProjection(etude)
    ? { etat: ETAT_CALCUL.CALCULE, erreurs: [] }
    : etatCalculRetrospectif(periodes);

  return { etude, results, anomalies, periodesProjetees, calcul };
}
