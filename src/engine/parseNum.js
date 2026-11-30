// ─── FINANCIAL ENGINE · parseNum ────────────────────────────────────────────
// Sprint R-002.B — extraction verbatim depuis Return-v3_57.jsx (ligne 729).
// Aucune dépendance React / DOM / stockage. Comportement inchangé.
//
// Source d'origine :
//   const parseNum=(v)=>{const n=parseFloat(String(v).replace(/[\s\u00A0]/g,"").replace(",",".")); return isNaN(n)?0:n;};

export const parseNum = (v) => {
  const n = parseFloat(String(v).replace(/[\s\u00A0]/g, "").replace(",", "."));
  return isNaN(n) ? 0 : n;
};
