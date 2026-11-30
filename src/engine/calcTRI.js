// ─── FINANCIAL ENGINE · calcTRI ─────────────────────────────────────────────
// Sprint R-002.B — extraction verbatim depuis Return-v3_57.jsx (lignes 1897-1935).
// Newton-Raphson hybride avec bisection de sécurité. Comportement inchangé.

export function calcTRI(flux) {
  if (flux.length < 2 || flux[0] >= 0) return null;

  const van = (r) => flux.reduce((s, f, i) => s + f / Math.pow(1 + r, i), 0);
  const dvan = (r) => flux.reduce((s, f, i) => (i > 0 ? s - (i * f) / Math.pow(1 + r, i + 1) : s), 0);

  // Recherche de bracket [lo, hi] tel que VAN(lo) et VAN(hi) sont de signes opposés
  let lo = -0.999, hi = 10;
  if (van(lo) * van(hi) > 0) {
    let found = false;
    for (const c of [-0.5, -0.2, 0, 0.05, 0.5, 2, 5, 20]) {
      if (van(lo) * van(c) <= 0) { hi = c; found = true; break; }
      if (van(c) * van(hi) <= 0) { lo = c; found = true; break; }
    }
    if (!found) return null;
  }

  // Newton-Raphson hybride avec bisection de sécurité
  let r = (lo + hi) / 2;
  for (let iter = 0; iter < 300; iter++) {
    const f = van(r);
    const df = dvan(r);
    if (Math.abs(df) < 1e-14 || isNaN(df)) {
      r = (lo + hi) / 2;
      if (van(lo) * van(r) <= 0) hi = r; else lo = r;
      continue;
    }
    const r2 = r - f / df;
    if (r2 > lo && r2 < hi) {
      if (Math.abs(r2 - r) < 1e-10) return r2;
      r = r2;
    } else {
      r = (lo + hi) / 2;
    }
    if (van(lo) * van(r) <= 0) hi = r; else lo = r;
    if (Math.abs(hi - lo) < 1e-10) break;
  }
  return (r > -1 && r < 50) ? r : null;
}
