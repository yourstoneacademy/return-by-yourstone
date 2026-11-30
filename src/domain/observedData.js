// ─── DOMAIN · ObservedData ──────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Données observées d'une Étude en mode
// rétrospective. Contrat gelé : periodes[].
//
// Ne modélise que les périodes d'exploitation (An.1+), comme `annees` côté
// legacy. "Possibilité de distinguer ultérieurement réel/calculé/estimé"
// volontairement PAS implémentée (Model Freeze l'interdit explicitement
// pour ce sprint — "NE PAS ajouter provenance").

import { createPeriode } from "./periode.js";

export function createObservedData({ periodes = [] } = {}) {
  return {
    periodes: (periodes || [])
      .map((p) => createPeriode(p))
      .sort((a, b) => a.annee - b.annee),
  };
}

export function getPeriode(observedData, annee) {
  return observedData.periodes.find((p) => p.annee === Number(annee)) || null;
}

// Retourne un nouvel ObservedData avec la période ajoutée/remplacée —
// une Étude ne doit pas écraser silencieusement une autre étude, mais au
// sein d'une même Étude, une période peut légitimement être mise à jour
// (comportement identique au legacy setAnnees).
export function withPeriode(observedData, periode) {
  const created = createPeriode(periode);
  const others = observedData.periodes.filter((p) => p.annee !== created.annee);
  return createObservedData({ periodes: [...others, created] });
}

// removePeriode — R-002.H. Retire la période de l'année donnée, ne touche
// à aucune autre période, aucune réindexation (symétrique de withPeriode).
export function removePeriode(observedData, annee) {
  const target = Number(annee);
  return createObservedData({
    periodes: observedData.periodes.filter((p) => p.annee !== target),
  });
}
