// ─── FINANCIAL ENGINE · dotationAmort ───────────────────────────────────────
// Sprint 24B — dotation annuelle aux amortissements d'une Projection.
// Règle : la valeur théorique est une valeur PROPOSÉE (automatique), jamais un plancher.
//   • champ absent / vide / blanc / non numérique  → AUTOMATIQUE : valeur théorique (comportement historique conservé) ;
//   • nombre valide, y compris 0 ("0", 0, "0,0")   → EXPLICITE : cette valeur, même nulle.
// L'ancienne écriture `parseNum(saisie) || théorique` confondait 0 et absence : un 0 saisi était
// remplacé par la valeur théorique.
export function dotationSaisieExplicite(saisie) {
  if (saisie === undefined || saisie === null) return null;
  const s = String(saisie).replace(/[\s\u00A0]/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null; // "12abc" ou "abc" : non numérique → traité comme une absence
}

export function resoudreDotationAnnuelle(saisie, theorique) {
  const explicite = dotationSaisieExplicite(saisie);
  return explicite === null
    ? { valeur: theorique, source: "theorique" }
    : { valeur: explicite, source: "saisie" };
}
