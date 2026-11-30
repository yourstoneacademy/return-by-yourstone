// ─── APPLICATION · prepareForUI ─────────────────────────────────────────────
// Sprint R-002.C. Assemble les données calculées dans une forme prête à être
// consommée par l'UI — sans contenir elle-même de JSX, de CSS ni de logique
// de présentation (le formatage visuel reste la responsabilité de l'UI,
// cf. `fmt` dans Return-v3_57.jsx, inchangé).
//
// L'UI actuelle (TabBien, TabComptabilite, TabSimHypotheses, etc.) consomme
// encore la forme legacy (bien/annees/hypotheses/simHypotheses) — ce sprint
// ne réécrit pas l'UI (R-002.E). prepareEtudeForUI() sert donc de pont :
// Application traduit l'Étude du Domain vers cette forme, plus les
// résultats et anomalies calculés, sans dupliquer l'adaptateur (réutilise
// toLegacyEntry()).

import { toLegacyEntry } from "./loadEtude.js";

export function prepareEtudeForUI(computed) {
  const { etude, results, anomalies } = computed;
  const legacy = toLegacyEntry(etude);
  return {
    id: etude.id,
    mode: legacy.mode, // "analyse" | "simulation" — forme consommée par l'UI actuelle
    bien: legacy.bien,
    annees: legacy.annees,
    hypotheses: legacy.hypotheses,
    simHypotheses: legacy.simHypotheses,
    createdAt: legacy.createdAt,
    results,
    anomalies,
  };
}
