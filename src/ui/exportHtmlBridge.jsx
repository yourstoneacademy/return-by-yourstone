// ─── UI · exportHtmlBridge ──────────────────────────────────────────────────
// Sprint 29 — pont entre les onglets de résultats et l'export HTML.
//
// L'export rend l'onglet une seconde fois, hors écran, à largeur fixe « bureau » (indépendante de l'écran de
// l'utilisateur). Les onglets qui gardent un état LOCAL affiché (Performance : année analysée et vue ; Synthèse IA :
// texte et note générés) le PUBLIENT dans un registre au fil des rendus, et la copie hors écran en est « amorcée ».
// Aucune donnée métier n'est stockée ici : uniquement la sélection d'affichage, jamais persistée.
// Hors export (contexte absent) tous ces hooks sont neutres : le comportement à l'écran est strictement inchangé.
import { createContext, useContext, useEffect } from "react";

// valeur : null (défaut)
//        | { mode: "live", registre: { current: {} } }              — rendu normal à l'écran
//        | { mode: "export", largeur: number, graines: {…} }        — copie hors écran destinée à l'export
export const ExportHtmlContext = createContext(null);

export function useModeExport() {
  const c = useContext(ExportHtmlContext);
  return !!c && c.mode === "export";
}

// Largeur imposée (px) en mode export ; null sinon (le hook useWindowSize lit alors la fenêtre réelle).
export function useLargeurExport() {
  const c = useContext(ExportHtmlContext);
  return c && c.mode === "export" && c.largeur > 0 ? c.largeur : null;
}

// État initial d'un onglet en mode export ; undefined hors export.
export function useGraineExport(ongletId) {
  const c = useContext(ExportHtmlContext);
  return c && c.mode === "export" && c.graines ? c.graines[ongletId] : undefined;
}

// Publie l'état d'affichage local d'un onglet (rendu normal uniquement).
export function usePublierEtatExport(ongletId, etat) {
  const c = useContext(ExportHtmlContext);
  const registre = c && c.mode === "live" ? c.registre : null;
  useEffect(() => {
    if (registre) registre.current[ongletId] = etat;
  });
  useEffect(() => () => {
    if (registre) delete registre.current[ongletId];
  }, [registre, ongletId]);
}
