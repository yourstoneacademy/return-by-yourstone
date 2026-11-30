
// R-002.N7 — Jeux de cas représentatifs servant de référence de non-régression.
// Les sorties « avant N7 » de ces cas sont figées dans referenceAvantN7.json
// (générées par le moteur AVANT toute modification de computeSimulation).

const pret = (o = {}) => ({ montant_emprunt: "160000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400", ...o });
const bienBase = { nom: "Blagnac", prix_achat: "160000", frais_notaire: "12800", travaux_acquisition: "0", valeur_venale_acquisition: "165000", annee_achat: "2026", annee_exploitation: "2026", duree_amortissement: 25, prets: [pret()] };
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
// ADAPTATION JUSTIFIÉE (Sprint 36) : la dotation de la Projection vient désormais des composants (base saisie librement, 0 par défaut). Pour que
// ces références de non-régression continuent de prouver que RIEN d'autre n'a bougé, les cas reproduisent l'ancienne dotation avec le nouveau
// mécanisme : un seul composant 100 % sur 25 ans (= duree_amortissement du bien) et base = 80 % du prix + travaux (= 128 000 pour ce bien),
// soit exactement l'ancienne dotation théorique 5 120 ; le cas « dotation saisie 5 200 » prend la base 5 200 × 25 = 130 000.
const AMORT_LEGACY = { base_amortissable: "128000", amort_composants: [{ id: "legacy", label: "Équivalent ancienne dotation", pct: 100, duree: 25 }] };
const sim = (o = {}) => ({ ...AMORT_LEGACY, duree_projection: 8, loyer_initial: "650", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "", ...o });

export const CAS_PROJECTION = {
  base: { bien: bienBase, sim: sim(), hyp },
  duree1: { bien: bienBase, sim: sim({ duree_projection: 1 }), hyp },
  duree2: { bien: bienBase, sim: sim({ duree_projection: 2 }), hyp },
  duree5: { bien: bienBase, sim: sim({ duree_projection: 5 }), hyp },
  duree20_defaut: { bien: bienBase, sim: sim({ duree_projection: "" }), hyp },
  deux_prets: { bien: { ...bienBase, prets: [pret(), pret({ montant_emprunt: "20000", duree_emprunt: "7", taux_emprunt: "4.2", taux_adi: "0" })] }, sim: sim({ duree_projection: 12 }), hyp },
  sans_pret_repli: { bien: { ...bienBase, prets: [] }, sim: sim({ interets_annee1: "4800", capital_annee1: "3900" }), hyp },
  sans_scenario: { bien: bienBase, sim: { ...AMORT_LEGACY }, hyp },
  vacance0_revalo0: { bien: bienBase, sim: sim({ taux_vacance: 0, revalorisation_loyer: 0 }), hyp },
  charges0_travaux_vide: { bien: bienBase, sim: sim({ charges_pct_loyers: 0, travaux_annuels: "" }), hyp },
  charges_fortes: { bien: bienBase, sim: sim({ charges_pct_loyers: 55, travaux_annuels: "1500", taux_vacance: 12 }), hyp },
  dotation_saisie_is_custom: { bien: bienBase, sim: sim({ dotation_amort: "5200", base_amortissable: "130000", taux_is: 25, taux_is_seuil: 20000 }), hyp },
  loyer_vide: { bien: bienBase, sim: sim({ loyer_initial: "" }), hyp },
  bien_vide: { bien: { prets: [] }, sim: sim({ base_amortissable: "0" }), hyp },
};
const an = (o = {}) => ({ loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "", ...o });
export const CAS_RETRO = {
  trous: { bien: bienBase, annees: { 1: an(), 3: an({ loyers_hc: "4000" }), 7: an({ travaux: "1200" }) }, hyp },
  valeurs_speciales: { bien: bienBase, annees: { 1: an({ is: "" }), 2: an({ is: "0", capital_rembourse_saisi: "0" }), 3: an({ is: 0 }), 4: (() => { const o = an(); delete o.is; return o; })() }, hyp },
  deux_prets: { bien: { ...bienBase, prets: [pret(), pret({ montant_emprunt: "20000", duree_emprunt: "7" })] }, annees: { 1: an(), 2: an({ capital_rembourse_saisi: "7100" }) }, hyp },
};
