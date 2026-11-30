// ─── UI · sidebarPreference ─────────────────────────────────────────────────
// Sprint 26 — préférence d'interface « sidebar desktop rétractée », PURE et testée.
//   • clé localStorage `ys:sidebarCollapsed`, booléen sérialisé "true" / "false", défaut false ;
//   • préférence LOCALE et UNIQUE (partagée par le Dashboard et le workspace d'une étude, état porté par App) ;
//   • lue de façon synchrone avant le premier rendu (initialiseur de useState) pour éviter tout flash de largeur ;
//   • indépendante des données métier : jamais écrite dans les exports, imports ou profils (ceux-ci passent par Application/Repositories,
//     qui ne connaissent pas cette clé) et non touchée par « Réinitialiser » (préférence d'affichage, pas une donnée).
export const SIDEBAR_COLLAPSED_KEY = "ys:sidebarCollapsed";
export const SIDEBAR_WIDTH_EXPANDED = 220;
export const SIDEBAR_WIDTH_COLLAPSED = 60;
export const SIDEBAR_DRAWER_WIDTH = 260;      // tiroir mobile (< 600 px) : inchangé, jamais réduit par la préférence
export const SIDEBAR_TRANSITION = "width 0.18s ease";
// Sprint 27 : sous `prefers-reduced-motion: reduce`, la transition de largeur est neutralisée (changement immédiat) ; sinon rendu historique inchangé.
export const sidebarTransition = (reduceMotion) => (reduceMotion ? "none" : SIDEBAR_TRANSITION);

// Le stockage est INJECTÉ (règle d'architecture : src/ui/ n'accède jamais directement au stockage du navigateur) — App passe le localStorage réel.
export function lireSidebarCollapsed(storage) {
  try {
    const v = storage && storage.getItem(SIDEBAR_COLLAPSED_KEY);
    return v === "true";                       // absent, "false", valeur invalide ou stockage indisponible → false
  } catch { return false; }
}

export function ecrireSidebarCollapsed(collapsed, storage) {
  try { if (!storage) return false; storage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "true" : "false"); return true; } catch { return false; }
}

// La préférence ne s'applique qu'au desktop/tablette (≥ 600 px) : sur mobile le tiroir reste déployé.
export const sidebarEffectiveCollapsed = (collapsed, isMobile) => !isMobile && !!collapsed;
export const sidebarWidth = (collapsed) => (collapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED);
