// ─── FINANCIAL ENGINE · mensualitePret ──────────────────────────────────────
// Sprint 43 — SOURCE UNIQUE de la mensualité de remboursement du CAPITAL d'un prêt et de la lecture du taux saisi.
// (Sprint 42 : fonctions introduites côté interface, pour la Synthèse Bien & Financement ; remontées ici pour que le moteur d'amortissement les partage
//  avec la carte de prêt, le total des intérêts et la Synthèse, sans copie de formule.)
//
// Taux annuel en FRACTION (0,035 pour 3,5 %), durée en années.
//   • taux ≠ 0 : formule d'amortissement à mensualité constante, STRICTEMENT inchangée ;
//   • taux = 0 : capital ÷ nombre de mensualités (un prêt sans intérêt rembourse son capital de façon linéaire) ;
//   • taux ABSENT (null : champ vide ou non numérique, cf. tauxSaisi) : 0 — un taux non renseigné n'est pas un prêt à 0 % ;
//   • capital ou durée absents / nuls (ou capital ≤ 0 à 0 %) : 0 (jamais NaN ni Infinity).
export function mensualiteCapital(capital, tauxAnnuel, dureeAns) {
  if (tauxAnnuel == null) return 0;
  const tm = tauxAnnuel / 12, n = dureeAns * 12;
  if (!capital || !n) return 0;
  if (tm === 0) return capital > 0 && n > 0 ? capital / n : 0;
  return tm ? (capital * tm) / (1 - Math.pow(1 + tm, -n)) : 0;
}

// Taux annuel SAISI en fraction (« 3,5 » → 0,035 ; « 0 » → 0), ou null si le champ est vide / non numérique. parseNum seul ne permet pas la
// distinction (il renvoie 0 dans les deux cas) : sans elle, un prêt dont le taux n'est pas encore saisi passerait pour un prêt à 0 %.
export function tauxSaisi(brut) {
  const n = parseFloat(String(brut).replace(/[\s\u00A0]/g, "").replace(",", "."));
  return Number.isNaN(n) ? null : n / 100;
}
