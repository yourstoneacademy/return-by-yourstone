// R-002.N10 — Batterie de cas du comparateur, servant de référence de non-régression.
// Les sorties « avant N10 » (comparateur N9) sont figées dans comparateurAvantN10.json,
// générées AVANT toute modification de la règle de l'agrégat des charges courantes.
import { comparerEtudes } from "../../comparerEtudes.js";
import { recalculateEtude } from "../../recalculateEtude.js";
import { loadEtudeFromLegacy } from "../../loadEtude.js";
import { CAS_PROJECTION } from "../../../engine/__tests__/fixtures/casReference.js";

const { base } = CAS_PROJECTION;
const SIM = { duree_projection: 5, loyer_initial: "1500", charges_pct_loyers: 20, travaux_annuels: "300", taux_vacance: 5 };
export const etudeProjection = (sim = {}) => loadEtudeFromLegacy({ id: "p", mode: "simulation", bien: { ...base.bien, id: "bien-commun-test" }, annees: {}, hypotheses: base.hyp, simHypotheses: { ...base.sim, ...SIM, ...sim } });
export const etudeRetro = (annees) => loadEtudeFromLegacy({ id: "r", mode: "analyse", bien: { ...base.bien, id: "bien-commun-test" }, hypotheses: base.hyp, annees });

const miroir = (p) => ({
  loyers_hc: p.donnees.loyers_hc, travaux: p.donnees.travaux, dotation_amortissement: p.donnees.dotation_amortissement,
  interets_emprunt: p.donnees.interets_emprunt, adi: p.donnees.adi, capital_rembourse_saisi: p.donnees.capital_rembourse, is: p.donnees.is,
  charges_copro: p.donnees.charges_courantes_agregees, assurance_pno: "0", honoraires_gerance: "0", gli: "0", taxe_fonciere: "0",
});
const POSTES = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];
const sansPostes = (d) => { const o = { ...d }; for (const p of POSTES) delete o[p]; return o; };
const postesVides = (d) => ({ ...d, charges_copro: "", assurance_pno: "  ", honoraires_gerance: null, gli: undefined, taxe_fonciere: "" });
const rentable = { loyers_hc: "30000", charges_copro: "500", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0" };

export function CAS() {
  const pp = recalculateEtude(etudeProjection({ duree_projection: 5 })).periodesProjetees;
  const mir = Object.fromEntries(pp.map((p) => [p.annee, miroir(p)]));
  const pp7 = recalculateEtude(etudeProjection({ duree_projection: 7 })).periodesProjetees;
  return {
    miroir_5_ans: { proj: {}, retro: mir },
    miroir_annee2_postes_vides: { proj: {}, retro: { ...mir, 2: postesVides(mir[2]) } },
    miroir_annee3_postes_absents: { proj: {}, retro: { ...mir, 3: sansPostes(mir[3]) } },
    trous_1_4_7: { proj: { duree_projection: 7 }, retro: Object.fromEntries([1, 4, 7].map((a) => [a, miroir(pp7[a - 1])])) },
    is_vide: { proj: {}, retro: { 1: { ...rentable, is: "" } } },
    is_zero: { proj: {}, retro: { 1: { ...rentable, is: "0" } } },
    is_absent: { proj: {}, retro: { 1: { ...rentable } } },
    is_saisi: { proj: {}, retro: { 1: { ...rentable, is: "500" } } },
    capital_zero: { proj: {}, retro: { 1: { ...rentable, is: "0", capital_rembourse_saisi: 0 } } },
    capital_saisi: { proj: {}, retro: { 1: { ...rentable, is: "0", capital_rembourse_saisi: "7100" } } },
    capital_abc: { proj: {}, retro: { 1: { ...rentable, is: "0", capital_rembourse_saisi: "abc" } } },
    champs_vides: { proj: {}, retro: { 1: { ...rentable, is: "0", loyers_hc: "", adi: "", dotation_amortissement: undefined } } },
    annees_decalees: { proj: { duree_projection: 4 }, retro: { 1: { ...rentable, is: "0" }, 6: { ...rentable, is: "0" } } },
    un_poste_renseigne: { proj: {}, retro: { 1: { loyers_hc: "30000", charges_copro: "", assurance_pno: "", honoraires_gerance: "250", gli: "", taxe_fonciere: "", is: "0" } } },
    aucun_poste_cle: { proj: {}, retro: { 1: { loyers_hc: "30000", is: "0" }, 2: { loyers_hc: "30000", is: "0" } } },
    postes_formats_fr: { proj: {}, retro: { 1: { ...rentable, charges_copro: "1 234,50", gli: "0,5", is: "0" } } },
  };
}

export function sorties() {
  return Object.fromEntries(Object.entries(CAS()).map(([nom, c]) => [nom, comparerEtudes(etudeProjection(c.proj), etudeRetro(c.retro))]));
}
