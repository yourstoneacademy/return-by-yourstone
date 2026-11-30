// ─── FINANCIAL ENGINE · indexAnnees ─────────────────────────────────────────
// R-002.N3 / N4 — Entrée annuelle commune de computeAllYears et detectAnomalies.
// `annees` accepte DEUX formes, équivalentes pour le calcul :
//   - legacy : objet { [annee]: donnees }  (inchangé ; appels du monolithe)
//   - canonique : Periode[] = [{ annee, donnees }]  (etude.observedData.periodes)
// La forme Periode[] est simplement indexée par année (donnees par référence,
// aucune copie ni nettoyage : les valeurs "", 0, "0" et undefined restent
// distinctes). Si une année est répétée, la dernière l'emporte, comme la
// conversion Periode[] → annees de legacyReturnAdapter.
export function indexAnnees(annees) {
  if (!Array.isArray(annees)) return annees || {};
  const index = {};
  for (const p of annees) index[p.annee] = p.donnees;
  return index;
}
