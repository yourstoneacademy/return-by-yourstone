// ─── UI · fluxSynthese ──────────────────────────────────────────────────────
// Sprint 30 — données d'AFFICHAGE de la vue « Synthèse » de l'onglet Flux de trésorerie (fonctions pures, testées).
// RÈGLE : aucune formule financière ici. Les quatre KPI viennent DIRECTEMENT de `results` (r.caf, r.ftdi, r.cf_mensuel, r.dscr) pour l'année
// analysée ; ce module sélectionne, identifie la période et prépare les séries des deux graphiques. Il ne recalcule jamais un flux, un cumul
// ni un ratio. Le DSCR présenté est le DSCR ANNUEL fourni par le moteur (`r.dscr`) : jamais cumulé, jamais moyenné pour un KPI.
//   • années d'exploitation = annee > 0 (An.0 est une année d'investissement, jamais comptée ni proposée) ;
//   • la sélection d'année réutilise `resoudreAnneeSelectionnee` du Sprint 28 (An.1 par défaut, repli sur la 1re année disponible) ;
//   • une valeur absente (null / undefined / non numérique) reste ABSENTE : jamais remplacée par zéro pour un KPI ou une sparkline ;
//   • les sparklines vont de la 1re année d'exploitation à l'année analysée (jamais d'année postérieure) ;
//   • `preparerCourbesFlux` est l'EXTRACTION À L'IDENTIQUE de la préparation, auparavant en ligne dans l'onglet Graphiques, des courbes c6 (CAF / FTDi)
//     et c7 (DSCR annuel + seuil 1,0 + moyenne) : elle est partagée par la Synthèse Flux et l'onglet Graphiques (mêmes valeurs, mêmes conventions).
import { anneesExploitation, resoudreAnneeSelectionnee } from "./performanceSynthese.js";

export { anneesExploitation, resoudreAnneeSelectionnee };

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Seuils de lecture du DSCR EXISTANTS (tableau DSCR de l'onglet Flux, graphique c7) — présentation uniquement.
export const SEUIL_DSCR_COUVERT = 1.0;
export const SEUIL_DSCR_PARTIEL = 0.6;

// Classe de lecture d'un DSCR annuel : "couverte" (≥ 1,0) | "partielle" (≥ 0,6) | "effort" (< 0,6) ; null si la valeur est absente.
export function qualificatifDscr(v) {
  const x = num(v);
  if (x === null) return null;
  return x >= SEUIL_DSCR_COUVERT ? "couverte" : x >= SEUIL_DSCR_PARTIEL ? "partielle" : "effort";
}

const lignes = (results) => (results || []).filter((r) => r && typeof r.annee === "number" && r.annee >= 0);

export function resumeFlux(results, anneeDemandee) {
  const tous = lignes(results);
  const an0 = tous.find((r) => r.annee === 0) || null;
  const exploit = tous.filter((r) => r.annee > 0);
  const anneeSel = resoudreAnneeSelectionnee(results, anneeDemandee);
  const idxSel = anneeSel === null ? -1 : exploit.findIndex((r) => r.annee === anneeSel);
  const ligne = idxSel >= 0 ? exploit[idxSel] : null;                 // ligne de l'année analysée
  const jusquaSel = idxSel >= 0 ? exploit.slice(0, idxSel + 1) : [];  // de la 1re année d'exploitation à l'année analysée (comprise)

  const kpi = (cle) => ({
    valeur: ligne ? num(ligne[cle]) : null,
    annee: ligne ? ligne.annee : null,
    anneeCivile: ligne ? ligne.anneeCivile : null,
  });
  // Sparkline : valeurs numériques fournies par le moteur de la 1re année d'exploitation à l'année analysée ; une valeur absente est écartée
  // (jamais remplacée par 0) ; moins de deux valeurs : pas de sparkline.
  const spark = (cle) => {
    const v = jusquaSel.map((r) => num(r[cle])).filter((x) => x !== null);
    return v.length >= 2 ? v : null;
  };
  const dscr = kpi("dscr");
  return {
    anneeSelectionnee: anneeSel,
    options: anneesExploitation(results),
    nbExploitation: exploit.length,
    nbJusquaSelection: jusquaSel.length,
    debutCivile: exploit.length ? exploit[0].anneeCivile : null,
    finCivile: exploit.length ? exploit[exploit.length - 1].anneeCivile : null,
    an0Civile: an0 ? an0.anneeCivile : null,
    aAn0: !!an0,
    caf: kpi("caf"),
    ftdi: kpi("ftdi"),
    cf_mensuel: kpi("cf_mensuel"),
    dscr: { ...dscr, qualificatif: qualificatifDscr(dscr.valeur) },
    sparks: { caf: spark("caf"), ftdi: spark("ftdi"), cf_mensuel: spark("cf_mensuel"), dscr: spark("dscr") },
  };
}

// ── Courbes c6 / c7 : extraction à l'identique de la préparation de l'onglet Graphiques (Sprint 30) ───────────────────────────────────────
// c6 — CAF (courbe) + FTDi (barres) : toutes les années d'exploitation, An.0 exclue ; `r.caf || 0` et `r.ftdi || 0` conservés tels quels (convention existante) ;
//      échelle : min(0, valeurs) → 1,05 × max(valeurs) (ou 1 sans valeur).
// c7 — DSCR annuel : années où `r.dscr` est fourni (≠ null/undefined) ; moins de deux points : pas de graphique ; moyenne simple de ces points ;
//      seuil 1,0 ; échelle 0 → max(1,2 ; valeurs) + 0,05.
export function preparerCourbesFlux(results) {
  const annees = (results || []).filter((r) => r.annee > 0);
  if (!annees.length) return { annees, c6: null, c7: null };
  const labels = annees.map((r) => String(r.anneeCivile));
  const cafVals = annees.map((r, i) => ({ x: labels[i], y: r.caf || 0 }));
  const ftdiVals = annees.map((r, i) => ({ x: labels[i], y: r.ftdi || 0 }));
  const allC6 = [...cafVals, ...ftdiVals].map((p) => p.y);
  const c6 = {
    labels, cafVals, ftdiVals,
    yMin: Math.min(0, ...allC6),
    yMax: allC6.length > 0 ? Math.max(...allC6) * 1.05 : 1,
  };
  const dscrVals = annees.filter((r) => r.dscr != null).map((r) => ({ x: String(r.anneeCivile), y: r.dscr }));
  let c7 = null;
  if (dscrVals.length >= 2) {
    const dscrMoy = dscrVals.reduce((s, p) => s + p.y, 0) / dscrVals.length;
    const dscrAllY = dscrVals.map((p) => p.y);
    c7 = {
      valeurs: dscrVals, moyenne: dscrMoy, moyenneLabel: dscrMoy.toFixed(2), seuil: 1.0,
      yMin: 0, yMax: Math.max(1.2, ...dscrAllY) + 0.05,
    };
  }
  return { annees, c6, c7 };
}
