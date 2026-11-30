// ─── UI · syntheseEnrichissement ────────────────────────────────────────────
// Sprint 40 — logique PURE du tableau unique de l'onglet « Synthèse » (aucun React, aucun DOM, aucun moteur).
//
//   Enrichissement brut cumulé = CAF cumulée + Plus-value latente cumulée
//   Enrichissement net généré  = Enrichissement brut cumulé − Impôt lié à la revente
//
// Les trois valeurs de départ sont LUES, jamais recalculées : elles viennent des lignes de `calculerTableauxPlusValue`
// (ui/plusValueTableaux.js) — celles-là mêmes qui alimentent Plus-value → Détail comptable (« Plus-value latente cumulée »,
// « Impôt lié à la revente ») et la CAF cumulée du moteur (`cafCumul`). Seules deux opérations arithmétiques simples sont faites ici.
// Horizon : dernière année de l'étude (durée totale d'investissement retenue par les calculs existants), pour les trois valeurs.

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Les deux seules opérations du sprint. Une valeur absente (null / non fini) rend le résultat indisponible (null), jamais 0.
export function enrichissementBrut(cafCumulee, plusValueLatenteCumulee) {
  const c = num(cafCumulee), p = num(plusValueLatenteCumulee);
  return c == null || p == null ? null : c + p;
}
export function enrichissementNet(brut, impotRevente) {
  const b = num(brut), i = num(impotRevente);
  return b == null || i == null ? null : b - i;
}

// `tableaux` = sortie de calculerTableauxPlusValue (une ligne par année, An.0 incluse). Retourne null s'il n'y a aucune année d'exploitation.
// L'impôt de revente est un montant positif (« − Impôt » est un libellé de soustraction) ; absent → 0 est déjà traité par ligneTableau1.
export function construireSyntheseEnrichissement(tableaux) {
  const rows = (tableaux || []).filter((x) => x && num(x.annee) != null && x.annee > 0);
  if (rows.length === 0) return null;
  const x = rows.reduce((a, b) => (b.annee > a.annee ? b : a));
  const caf = num(x.caf_cumul);
  const pv = num(x.pv_cumulee);
  // Sans valeur vénale / CRD exploitables, la ligne du Détail comptable n'affiche pas d'impôt (null) : on ne le remplace pas par 0 ici.
  const impot = x.vnr == null ? null : num(x.impot_revente);
  const brut = enrichissementBrut(caf, pv);
  return {
    annee: x.annee,
    anneeCivile: x.anneeCivile,
    cafCumulee: caf,
    plusValueLatenteCumulee: pv,
    enrichissementBrut: brut,
    impotRevente: impot,
    enrichissementNet: enrichissementNet(brut, impot),
  };
}
