// ─── UI · chartScale ────────────────────────────────────────────────────────
// Sprint 28 — graduations d'axe pour ChartDashboard (pur affichage, testé). Aucune donnée financière.
// Graduations « arrondies » (1 / 2 / 2,5 / 5 × 10^n). Pur calcul d'affichage.
export function graduations(min, max, cible = 5) {
  if (!(isFinite(min) && isFinite(max))) return [0, 1];
  if (min === max) { max = min + 1; }
  const brut = (max - min) / Math.max(1, cible);
  const mag = Math.pow(10, Math.floor(Math.log10(brut)));
  const r = brut / mag;
  const pas = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const debut = Math.floor(min / pas + 1e-9) * pas;
  const fin = Math.ceil(max / pas - 1e-9) * pas;
  const t = [];
  for (let v = debut; v <= fin + pas * 1e-6; v += pas) t.push(Math.abs(v) < pas * 1e-9 ? 0 : v);
  return t;
}

