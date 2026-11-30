// ─── UI · paybackCourbe ─────────────────────────────────────────────────────
// Sprint 28 — données du graphique « CAF cumulée — projection du délai de récupération (payback) », PARTAGÉES entre l'onglet Graphiques et la
// vue Synthèse de Performance. Extraction à l'identique de la préparation qui était écrite en ligne dans TabGraphiques (Sprint 25) :
//   • série affichée = `cafCumul` du moteur des ANNÉES D'EXPLOITATION (An.1…An.N), `|| 0` comme avant — aucune formule, aucun cumul recalculé ;
//   • Projection (au moins une ligne `simule`) : payback = calculerPayback(cafCumul de TOUTES les lignes, An.0 = − apport inclus) — payback.js inchangé ;
//   • Rétrospectif : interpolation historique entre deux années consécutives de la série AFFICHÉE (inchangée) ;
//   • le repère est posé sur la catégorie de l'année de franchissement (comportement historique).
// Différence documentée (et conservée) : la série tracée exclut An.0 alors que le payback de la Projection part d'An.0 (CAF cumulée = − apport).
// Les textes (libellés, unités) restent dans la couche React ; ce module ne renvoie que des données.
import { calculerPayback } from "./payback.js";

export function preparerCourbePayback(results) {
  const annees = (results || []).filter((r) => r && r.annee > 0);
  const isSimule = annees.some((r) => r.simule);
  const labels = annees.map((r) => String(r.anneeCivile));
  const valeurs = annees.map((r, i) => ({ x: labels[i], y: r.cafCumul || 0 }));
  const paybackSim = isSimule ? calculerPayback((results || []).map((r) => r.cafCumul)) : null;
  let repere = null; // { x, y:0, mois } (Projection) | { x, y:0, xCivil } (Rétrospectif)
  if (paybackSim) {
    if (paybackSim.statut === "atteint") repere = { x: labels[paybackSim.annee - 1], y: 0, mois: paybackSim.mois };
  } else {
    for (let i = 1; i < valeurs.length; i++) {
      const prev = valeurs[i - 1], curr = valeurs[i];
      if (prev.y < 0 && curr.y >= 0) {
        const t = Math.abs(prev.y) / (Math.abs(prev.y) + curr.y);
        const xCivil = parseInt(labels[i - 1]) + (parseInt(labels[i]) - parseInt(labels[i - 1])) * t;
        repere = { x: labels[i], y: 0, xCivil };
        break;
      }
    }
  }
  const ys = valeurs.map((p) => p.y);
  return {
    isSimule, labels, valeurs, paybackSim, repere,
    statut: paybackSim ? paybackSim.statut : null,          // "atteint" | "deja" | "non_atteint" | null (Rétrospectif : pas de résumé textuel, comme avant)
    yMin: ys.length ? Math.min(...ys) : 0,
    yMax: ys.length ? Math.max(...ys) : 1,
  };
}
