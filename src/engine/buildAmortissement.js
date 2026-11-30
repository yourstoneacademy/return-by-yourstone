// ─── FINANCIAL ENGINE · buildAmortissement ──────────────────────────────────
// Sprint R-002.B — extraction verbatim depuis Return-v3_57.jsx (lignes 1938-1953).
// Comportement inchangé : mensualité constante, intérêts/capital par mois,
// agrégation par année.

// Sprint 43 — taux 0 % valide. `tauxAnnuel` : fraction (0,035), 0 pour un prêt explicitement à 0 %, null/undefined/NaN pour un taux ABSENT (pas d'échéancier :
// un taux non renseigné n'est pas un prêt à 0 %, cf. mensualitePret.tauxSaisi). Avant : `!tauxAnnuel` écartait aussi le 0 → aucun remboursement de capital, CRD 0,
// annuité 0, intérêts 0 pour un prêt à 0 %. À 0 % : mensualité = capital ÷ n (source unique mensualiteCapital), intérêts nuls, CRD linéaire jusqu'à 0.
// Taux ≠ 0 : calcul inchangé (même formule, même boucle mensuelle, mêmes conventions d'années et d'arrêt).
import { mensualiteCapital } from "./mensualitePret.js";

export function buildAmortissement(capital, tauxAnnuel, dureeAns) {
  if (!capital || !dureeAns || tauxAnnuel == null || Number.isNaN(tauxAnnuel)) return [];
  const tm = tauxAnnuel / 12, n = dureeAns * 12;
  const M = mensualiteCapital(capital, tauxAnnuel, dureeAns);
  let crd = capital;
  const rows = [];
  for (let a = 1; a <= dureeAns; a++) {
    let int = 0, cap = 0;
    const debut = crd;
    for (let m = 0; m < 12; m++) {
      if (crd < 0.01) break;
      const i = crd * tm, c = M - i;
      int += i; cap += c; crd = Math.max(0, crd - c);
    }
    rows.push({ annee: a, interets: int, capital_rembourse: cap, annuite: int + cap, crd_debut: debut, crd_fin: crd });
    if (crd < 0.01) break;
  }
  return rows;
}
