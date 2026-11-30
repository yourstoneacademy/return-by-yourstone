// ─── UI · tokens ─────────────────────────────────────────────────────────────
// Sprint R-002.L. Jetons de couleur extraits de Return-v3_57.jsx.
//
// Existe comme module séparé (et non comme export nommé du monolithe) pour
// une raison structurelle précise : src/ui/charts.jsx (R-002.L) a besoin de
// ces couleurs, et Return-v3_57.jsx a besoin d'importer les composants de
// charts.jsx. Si `C` restait défini et exporté depuis Return-v3_57.jsx, la
// chaîne d'imports Return-v3_57.jsx → charts.jsx → Return-v3_57.jsx créerait
// une dépendance circulaire (interdite, sprint §Objectif 12). Ce module n'a
// aucune dépendance (ni React, ni autre) — juste des valeurs.
//
// Seul `C` a été extrait ici, pas `S` (l'objet de styles beaucoup plus
// large et encore utilisé partout dans le monolithe) : périmètre
// strictement nécessaire à cette extraction, pas une extraction générale
// du design system (hors périmètre du sprint).
export const C = {
  rose:"#FF1949", or:"#CDA34F", bleu:"#284EAF", noir:"#1C1917",
  brun:"#3D3A36", gris:"#5C5A57", fond:"#F9F8F6", blanc:"#FFFFFF",
  border:"#E8E5E0", vert:"#16A34A",
  raised:"#F2F0ED", // Header & Sidebar v3.3 §4 — fond de l'item de nav actif (mécanisme rose abandonné)
};
