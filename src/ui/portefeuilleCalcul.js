// ─── UI · portefeuilleCalcul ────────────────────────────────────────────────
// Sprint 20 — agrégats du portefeuille et état de calcul par bien. Fonction pure (aucun React, aucun stockage, aucune formule
// financière : les indicateurs d'un bien sont fournis par `kpisDe`, les mêmes qu'avant). Un bien Rétrospectif dont le calcul est
// bloqué (IS invalide) n'est JAMAIS compté comme un résultat valide : il est exclu de l'agrégat et signalé (nombre + détail).

import { etatCalculRetrospectif, ETAT_CALCUL } from "../engine/calculRetrospectif.js";

export function etatCalculEntree(entry) {
  if (!entry || entry.mode === "simulation") return { etat: ETAT_CALCUL.CALCULE, erreurs: [] };
  return etatCalculRetrospectif(entry.annees || {});
}

// kpisDe(entry) → { cafCumul, rendBrut } | null. Retour :
//   calcules : KPIs des biens calculables ; bloques : [{ id, nom, erreurs }] ; nbBloques ;
//   totalCafCumul / avgRendBrut : agrégats sur les seuls biens calculés ;
//   indisponible : true si au moins un bien est bloqué ET qu'aucun bien calculé ne permet un agrégat fiable.
export function agregatsPortefeuille(biens, kpisDe) {
  const calcules = []; const bloques = [];
  for (const entry of biens || []) {
    const { etat, erreurs } = etatCalculEntree(entry);
    if (etat === ETAT_CALCUL.BLOQUE) { bloques.push({ id: entry.id, nom: entry.bien?.nom || "", erreurs }); continue; }
    const k = kpisDe(entry);
    if (k) calcules.push(k);
  }
  const totalCafCumul = calcules.reduce((s, k) => s + k.cafCumul, 0);
  const avgRendBrut = calcules.length > 0 ? calcules.reduce((s, k) => s + k.rendBrut, 0) / calcules.length : 0;
  return { calcules, bloques, nbBloques: bloques.length, totalCafCumul, avgRendBrut, indisponible: bloques.length > 0 && calcules.length === 0 };
}
