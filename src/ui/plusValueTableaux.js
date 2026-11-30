// ─── UI · plusValueTableaux ─────────────────────────────────────────────────
// Sprint correctif Plus-value — logique PURE des deux tableaux de l'onglet Plus-value (aucun React, aucun DOM).
//
//   Tableau 1 — Enrichissement net patrimonial  : ENP_n = VNR_n − impôt de revente_n        (VNR_n = valeur vénale_n − CRD_n)
//   Tableau 2 — Enrichissement patrimonial net  : EPN_n = ENP_n + CAF cumulée_n − apport à l'investissement − capital remboursé cumulé_n   (Sprint 33)
//
// Décision du fondateur : le total final déduit l'apport à l'investissement (« Bien & Financement → Récapitulatif → Apport à
// l'investissement – Financement du bien »), valeur fournie par `apportInvestissement` (engine/apport.js) — jamais recalculée ici.
// Le tableau 2 REPREND l'ENP du tableau 1 : la VNR et l'impôt ne sont calculés qu'à un seul endroit (`ligneTableau1`).
// Impôt de revente : par défaut 0 (`IMPOT_REVENTE_NEUTRALISE`, appelants qui ne fournissent pas de règle, ex. Synthèse IA). Sprint 37 : l'onglet Plus-value fournit
// la règle validée (barème IS de Régime fiscal appliqué à valeur vénale − VNC, cf. engine/impotRevente.js) sous forme de FONCTION (ligne du moteur → montant).
// Le troisième paramètre accepte donc un nombre (constante) ou une fonction ; la formule ENP = VNR − impôt reste inchangée.

export const IMPOT_REVENTE_NEUTRALISE = 0;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Une ligne du tableau 1 pour une année de résultats (`r` = ligne de computeSimulation / computeAllYears).
export function ligneTableau1(r, impotReventeParam = IMPOT_REVENTE_NEUTRALISE) {
  let impotRevente = typeof impotReventeParam === "function" ? impotReventeParam(r) : impotReventeParam;
  const vv = num(r && r.valeur_venale);
  const crd = num(r && r.crd);
  if (vv == null || crd == null) return { annee: r && r.annee, valeur_venale: vv, crd, vnr: null, impot_revente: num(impotRevente) == null ? 0 : impotRevente, enp: null };
  const vnr = vv - crd;
  if (num(impotRevente) == null) impotRevente = 0;
  return { annee: r.annee, anneeCivile: r.anneeCivile, valeur_venale: vv, crd, vnr, impot_revente: impotRevente, enp: vnr - impotRevente };
}

// Les deux tableaux + les lignes annuelles, année par année. `apportInvest` vient de Bien & Financement (apportInvestissement) ; `impotRevente` = 0 ce sprint.
//
// Sprint 33 — principe validé par le fondateur : le remboursement du capital emprunté N'EST PAS un enrichissement (c'est un investissement :
// de la trésorerie transformée en patrimoine immobilier). Deux sources d'enrichissement seulement : la CAF générée par l'exploitation et la
// plus-value latente générée par la revalorisation du bien. Conséquences :
//   • Enrichissement annuel total généré_n = CAF_n + plus-value latente annuelle_n (aucun capital remboursé) ;
//   • EPN_n = ENP_n + CAF cumulée_n − apport à l'investissement − capital remboursé cumulé_n. La VNR (valeur vénale − CRD) augmente quand le CRD baisse :
//     cet effet est neutralisé par la déduction du capital remboursé cumulé = CRD An.0 − CRD An.n (variation du CRD du moteur, donc cohérente avec la VNR
//     quelle que soit la source — échéancier ou saisie — du capital remboursé ; le champ `capital_rembourse` de l'An.0 est le capital EMPRUNTÉ, jamais additionné).
//   • Plus-value latente annuelle : An.0 = plus-value latente du moteur (valeur vénale d'acquisition − prix d'achat) ; An.n = valeur vénale An.n − valeur vénale An.(n−1).
//   • Aucun recalcul de la CAF (r.caf du moteur, convention An.0 du moteur conservée) ni de la valeur vénale.
export function calculerTableauxPlusValue(results, apportInvest, impotRevente = IMPOT_REVENTE_NEUTRALISE) {
  const apport = num(apportInvest) == null ? 0 : apportInvest;
  const rows = (results || []).filter((r) => r && r.annee >= 0);
  const parAnnee = new Map(rows.map((r) => [r.annee, r]));
  const crd0 = num(parAnnee.get(0) && parAnnee.get(0).crd);
  return rows.map((r) => {
    const t1 = ligneTableau1(r, impotRevente);
    // L'An.0 du moteur Rétrospectif ne porte pas de `cafCumul` : à l'An.0 la CAF cumulée est, par définition, la CAF de l'An.0.
    const caf = num(r.cafCumul) != null ? r.cafCumul : (r.annee === 0 ? num(r.caf) : null);
    // Capital remboursé cumulé = baisse du CRD depuis l'An.0 (0 si l'An.0 est absent du jeu de résultats).
    const capitalCumul = crd0 != null && t1.crd != null ? crd0 - t1.crd : 0;
    const epn = t1.enp != null && caf != null ? t1.enp + caf - apport - capitalCumul : null;
    // Rendement sur apport à l'investissement : « — » (null) si la référence est nulle ou négative (pas de division par zéro).
    const rendement = epn != null && apport > 0 ? epn / apport : null;
    // Lignes annuelles (Sprint 33).
    const prev = parAnnee.get(r.annee - 1);
    const pvAnn = r.annee === 0 ? num(r.plus_value_latente)
      : (num(r.valeur_venale) != null && prev && num(prev.valeur_venale) != null ? r.valeur_venale - prev.valeur_venale : null);
    const cafAnn = num(r.caf);
    const totalAnn = cafAnn != null && pvAnn != null ? cafAnn + pvAnn : null;
    return { ...t1, caf_cumul: caf, apport_investissement: apport, capital_rembourse_cumul: capitalCumul, epn, rendement_apport: rendement,
      pv_cumulee: num(r.plus_value_latente), pv_annuelle: pvAnn, enrich_exploitation: cafAnn, enrich_revalorisation: pvAnn, enrich_annuel_total: totalAnn };
  });
}
