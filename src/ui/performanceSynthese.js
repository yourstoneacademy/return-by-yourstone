// ─── UI · performanceSynthese ───────────────────────────────────────────────
// Sprint 27 — données d'AFFICHAGE de la vue « Synthèse » de l'onglet Performance (fonctions pures, testées).
// RÈGLE : aucune formule financière ici. Toutes les valeurs viennent DIRECTEMENT des résultats du moteur (`results`) ;
// ce module ne recalcule jamais un cumul, un flux ni un indicateur, il sélectionne, identifie la période et décide de ce qui peut être comparé.
//   • années d'exploitation = annee > 0 (An.0 est une année d'investissement, jamais comptée comme année d'exploitation) ;
//   • la variation affichée (EBE, Résultat net, CAF) = valeur de l'année ANALYSÉE (Sprint 28) − celle de l'année d'exploitation PRÉCÉDENTE
//     (variation absolue) ; elle est absente (null) s'il n'existe pas d'année précédente, si sa valeur est absente/non numérique ou nulle ;
//   • la CAF cumulée n'est JAMAIS présentée comme un flux annuel : sa série (sparkline) est la suite des `cafCumul` fournis par le moteur, An.0 inclus lorsqu'il en fournit un ;
//   • la courbe EBE / Résultat net / CAF n'existe qu'à partir de deux années d'exploitation et exclut An.0.
// Sprint 28 — ANNÉE ANALYSÉE : les quatre KPI se lisent pour UNE année d'exploitation choisie (An.1 par défaut, sinon la première disponible ;
// An.0 n'est jamais proposée). Les valeurs viennent toujours directement de `results` pour cette année ; la variation compare l'année choisie à
// l'année d'exploitation DISPONIBLE précédente (absente pour la première année) ; les sparklines s'arrêtent à l'année choisie (jamais de période
// future suggérée) ; la CAF cumulée n'est jamais recalculée, ni présentée comme un flux annuel.
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

const lignes = (results) => (results || []).filter((r) => r && typeof r.annee === "number" && r.annee >= 0);

// Années d'exploitation réellement disponibles (annee > 0), dans l'ordre fourni par le moteur : options du sélecteur « Année analysée ».
export function anneesExploitation(results) {
  return lignes(results).filter((r) => r.annee > 0).map((r) => ({ annee: r.annee, anneeCivile: r.anneeCivile }));
}

// Année effectivement sélectionnée : la demandée si elle existe encore parmi les années d'exploitation ; sinon An.1 si disponible ; sinon la
// première année d'exploitation ; null s'il n'y en a aucune. Jamais d'année inventée, An.0 jamais retenue.
export function resoudreAnneeSelectionnee(results, demandee) {
  const exploit = lignes(results).filter((r) => r.annee > 0);
  if (!exploit.length) return null;
  if (demandee !== undefined && demandee !== null && exploit.some((r) => r.annee === demandee)) return demandee;
  const an1 = exploit.find((r) => r.annee === 1);
  return an1 ? an1.annee : exploit[0].annee;
}

export function resumePerformance(results, anneeDemandee) {
  const tous = lignes(results);
  const an0 = tous.find((r) => r.annee === 0) || null;
  const exploit = tous.filter((r) => r.annee > 0);
  const anneeSel = resoudreAnneeSelectionnee(results, anneeDemandee);
  const idxSel = anneeSel === null ? -1 : exploit.findIndex((r) => r.annee === anneeSel);
  const last = idxSel >= 0 ? exploit[idxSel] : null;             // « last » = ligne de l'année analysée (nom conservé : mêmes champs de sortie)
  const prev = idxSel >= 1 ? exploit[idxSel - 1] : null;          // année d'exploitation disponible précédente
  const jusquaSel = idxSel >= 0 ? exploit.slice(0, idxSel + 1) : [];

  const kpi = (cle) => {
    const valeur = last ? num(last[cle]) : null;
    const precedente = prev ? num(prev[cle]) : null;
    const delta = valeur !== null && precedente !== null && precedente !== 0 ? valeur - precedente : null;
    return { valeur, annee: last ? last.annee : null, anneeCivile: last ? last.anneeCivile : null, anneePrecedenteCivile: prev ? prev.anneeCivile : null, delta };
  };

  // Série de CAF cumulée : valeurs `cafCumul` FOURNIES par le moteur, An.0 inclus lorsqu'il en fournit une (Projection : − apport ; le moteur
  // Rétrospectif ne fournit pas `cafCumul` en An.0, son cumul démarre en An.1). Une valeur absente est écartée, jamais remplacée ni inventée ;
  // moins de deux valeurs : pas de série.
  const cumuls = tous.filter((r) => r.annee === 0 || (anneeSel !== null && r.annee <= anneeSel)).map((r) => num(r.cafCumul)).filter((v) => v !== null);
  const serieCafCumul = cumuls.length >= 2 ? cumuls : null;
  const cumulsTous = tous.map((r) => num(r.cafCumul)).filter((v) => v !== null);   // série COMPLÈTE (ligne du tableau détaillé)

  // Courbe de synthèse : années d'exploitation uniquement ; un point n'est gardé que si les trois valeurs sont numériques.
  const pointsCourbe = exploit.filter((r) => num(r.ebe) !== null && num(r.resultat_net) !== null && num(r.caf) !== null);
  return {
    anneeSelectionnee: anneeSel,
    options: exploit.map((r) => ({ annee: r.annee, anneeCivile: r.anneeCivile })),
    nbJusquaSelection: jusquaSel.length,   // années d'exploitation écoulées jusqu'à l'année analysée (comprise)
    nbExploitation: exploit.length,
    debutCivile: exploit.length ? exploit[0].anneeCivile : null,
    finCivile: exploit.length ? exploit[exploit.length - 1].anneeCivile : null,   // fin de la PÉRIODE complète (et non l'année analysée)
    an0Civile: an0 ? an0.anneeCivile : null,
    aAn0: !!an0,
    ebe: kpi("ebe"),
    resultat_net: kpi("resultat_net"),
    caf: kpi("caf"),
    cafCumul: {
      valeur: last ? num(last.cafCumul) : null,
      annee: last ? last.annee : null,
      anneeCivile: last ? last.anneeCivile : null,
      an0Civile: an0 ? an0.anneeCivile : null,
      serie: serieCafCumul,
      serieComplete: cumulsTous.length >= 2 ? cumulsTous : null,
    },
    // Sparklines : de An.1 à l'année analysée seulement (aucune période postérieure à la sélection).
    sparks: { ebe: jusquaSel.map((r) => r.ebe), resultat_net: jusquaSel.map((r) => r.resultat_net), caf: jusquaSel.map((r) => r.caf) },
    courbe: {
      indexSelection: pointsCourbe.findIndex((r) => r.annee === anneeSel),   // repère de l'année analysée sur la courbe (−1 si hors courbe)
      possible: exploit.length >= 2 && pointsCourbe.length >= 2,
      labels: pointsCourbe.map((r) => String(r.anneeCivile)),
      ebe: pointsCourbe.map((r) => r.ebe),
      resultat_net: pointsCourbe.map((r) => r.resultat_net),
      caf: pointsCourbe.map((r) => r.caf),
    },
  };
}

// Série de la ligne « CAF cumulée » du tableau détaillé : `cafCumul` du moteur de chaque année (An.0 inclus), jamais reconstruite.
export function serieCafCumulTableau(results) {
  return resumePerformance(results).cafCumul.serieComplete;
}
