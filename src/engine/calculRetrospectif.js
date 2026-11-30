// ─── FINANCIAL ENGINE · calculRetrospectif ─────────────────────────────────
// Sprint 20 — état de calcul EXPLICITE du mode Rétrospectif, transmis à tous les consommateurs (vues de résultats,
// tableau de bord, agrégats, comparaison, export PDF, synthèse). Un tableau de résultats vide ne suffit pas à distinguer
// une étude bloquée (IS invalide) d'une étude sans données : l'état est donc porté à part.
//
//   etat "calcule" — aucun IS invalide : les résultats sont calculés par computeAllYears.
//   etat "bloque"  — au moins un IS invalide : aucun résultat, `erreurs` liste { annee, brut } (années et valeurs fautives).
//
// Même règle que la garde de computeAllYears (anneesISInvalides) : bloqué ⇔ computeAllYears renvoie [] pour cause d'IS invalide.
// Fonctions pures, sans mutation des entrées. La Projection n'est pas concernée.

import { computeAllYears } from "./computeAllYears.js";
import { anneesISInvalides } from "./interpreterIS.js";

export const ETAT_CALCUL = Object.freeze({ CALCULE: "calcule", BLOQUE: "bloque" });

export function etatCalculRetrospectif(annees) {
  const erreurs = anneesISInvalides(annees);
  return { etat: erreurs.length > 0 ? ETAT_CALCUL.BLOQUE : ETAT_CALCUL.CALCULE, erreurs };
}

export function calculerRetrospectif(bien, annees, hypotheses) {
  const { etat, erreurs } = etatCalculRetrospectif(annees);
  return { etat, erreurs, results: etat === ETAT_CALCUL.BLOQUE ? [] : computeAllYears(bien, annees, hypotheses) };
}
