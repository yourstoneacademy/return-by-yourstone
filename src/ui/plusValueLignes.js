// ─── UI · plusValueLignes ───────────────────────────────────────────────
// Sprint 35 — les 10 lignes du tableau « Évolution de la valeur patrimoniale » (Sprint 34), exposées sous forme de VALEURS BRUTES par année pour
// le sous-onglet « Détail comptable » de Plus-value. AUCUNE formule : chaque valeur est lue telle quelle dans une ligne du moteur (`r`) ou de
// `calculerTableauxPlusValue` (`x`) ; seules les conventions d'affichage de la Synthèse (tiret quand la valeur n'existe pas, impôt présenté en négatif,
// revalorisation vide en An.0, capital remboursé vide s'il n'est pas > 0) sont reprises à l'identique pour que Synthèse et Détail ne divergent jamais.
// Le format (symbole €, signe « + », pourcentage) reste dans la couche React.

export const LIGNES_PATRIMOINE = ["vv", "prix", "pv-annuelle", "pv-cumulee", "reval", "crd", "capital", "vnr", "impot", "enp"];

// Sprint 36 — lignes du sous-onglet « Détail comptable » UNIQUEMENT : les dix lignes ci-dessus, avec « Dotation aux amortissements » et
// « Amortissements cumulés » insérées juste après la VNR (ordre imposé). La Synthèse (LIGNES_PATRIMOINE) reste inchangée.
// Les deux lignes sont strictement informatives : elles ne sont lues par aucune autre ligne (VNR, PV latente, impôt, ENP).
// Sprint 37 : « VNC (Valeur nette comptable) » juste sous « Amortissements cumulés » (ordre : VNR, dotation, amortissements cumulés, VNC).
// Sprint 38 : « Base taxable » puis « Taux applicable » immédiatement sous la VNC (Détail uniquement).
export const LIGNES_DETAIL_PATRIMOINE = LIGNES_PATRIMOINE.flatMap((id) => (id === "vnr" ? [id, "dotation", "amort-cumule", "vnc", "base-taxable", "taux-applicable"] : [id]));

// r = ligne du moteur pour l'année ; x = ligne correspondante de calculerTableauxPlusValue ; ctx = { prixAchat, capInit, cumulAmort, vnc }
// (vnc = valeur d'origine immobilisée − amortissements cumulés, calculée par engine/impotRevente.js ; la ligne ne fait que la lire) ; capInit = CRD An.0 du moteur ;
// cumulAmort = amortissements cumulés An.1…An.n calculés par l'appelant quand la ligne du moteur ne les porte pas, ex. Rétrospectif).
export function valeursLignesPatrimoine(r, x, ctx) {
  const nn = (v) => (v === undefined || v === null || (typeof v === "number" && Number.isNaN(v)) ? null : v);
  const prixAchat = ctx && ctx.prixAchat ? ctx.prixAchat : 0;
  // Sprint 38 : « Réf. prix d'achat » = prix d'achat FAI seul depuis le Sprint 44 (avant : + valeur du mobilier) (ctx.refPrixAchat, constante An.0…An.N) ; `prixAchat` seul reste utilisé par « reval ».
  const refPrixAchat = ctx && typeof ctx.refPrixAchat === "number" && Number.isFinite(ctx.refPrixAchat) ? ctx.refPrixAchat : prixAchat;
  const capInit = (ctx && ctx.capInit) || 0;
  const rembourse = capInit - r.crd;
  return {
    "vv": nn(r.valeur_venale),
    "prix": refPrixAchat ? refPrixAchat : null,
    "pv-annuelle": x ? nn(x.pv_annuelle) : null,
    "pv-cumulee": nn(r.plus_value_latente),
    "reval": r.annee > 0 && prixAchat > 0 ? r.plus_value_latente / prixAchat : null,
    "crd": nn(r.crd),
    "capital": rembourse > 0 ? rembourse : null,
    "vnr": nn(r.valeur_nette_revente),
    "impot": x && x.vnr != null ? (x.impot_revente ? -x.impot_revente : 0) : null,
    "enp": x ? nn(x.enp) : null,
    // Sprint 36 : An.0 = 0 pour les deux lignes ; le cumul exclut An.0.
    "dotation": r.annee === 0 ? 0 : (nn(r.dotation_amort) ?? 0),
    "vnc": ctx && typeof ctx.vnc === "number" && Number.isFinite(ctx.vnc) ? ctx.vnc : null,
    // Sprint 38 : valeurs déjà calculées par engine/impotRevente.js (résultat exceptionnel = base de l'impôt ; barème effectivement appliqué), lues telles quelles.
    "base-taxable": ctx && typeof ctx.baseTaxable === "number" && Number.isFinite(ctx.baseTaxable) ? ctx.baseTaxable : null,
    "taux-applicable": ctx && ctx.tauxApplicable ? ctx.tauxApplicable : null,
    "amort-cumule": r.annee === 0 ? 0 : (nn(r.amort_cumules) ?? (ctx && ctx.cumulAmort !== undefined ? ctx.cumulAmort : 0)),
  };
}
