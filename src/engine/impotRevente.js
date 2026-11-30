// ─── FINANCIAL ENGINE · impotRevente ────────────────────────────────────────
// Sprint 37 — VNC et impôt sur le résultat exceptionnel de revente (fonctions PURES, lecture seule).
//
//   Valeur d'origine immobilisée = prix d'achat (FAI) (onglet « Bien et financement »), mêmes données dans les deux modes. Sprint 44 : la valeur du mobilier,
//                                  considérée comme déjà comprise dans le prix FAI, n'est plus ajoutée (avant : prix d'achat + valeur du mobilier).
//   VNC_n                        = valeur d'origine immobilisée − amortissements comptables cumulés_n  (An.0 : aucun amortissement cumulé).
//   Résultat exceptionnel_n      = valeur vénale estimée_n − VNC_n.
//   Impôt de revente_n           = barème IS progressif de l'onglet « Régime fiscal » appliqué au résultat exceptionnel s'il est > 0 ; sinon 0
//                                  (aucun déficit, aucun report, aucune imputation).
//
// Le barème est celui de l'IS d'exploitation (taux réduit jusqu'au seuil, 25 % au-delà) : mêmes paramètres, même expression que
// `calculIs` de computeSimulation et que l'IS théorique de computeAllYears. Ces moteurs (et le TRI) ne sont PAS modifiés ce sprint ;
// l'égalité des barèmes est verrouillée par un test (sprint37.test.js).
import { parseNum } from "./parseNum.js";

// Taux normal de l'IS (fixe, affiché « 25 % » dans Régime fiscal) — même constante que les moteurs d'exploitation.
export const TAUX_IS_NORMAL = 0.25;

// Paramètres du barème, lus comme le moteur du mode concerné : Projection = hypothèses de simulation prioritaires sur Régime fiscal ;
// Rétrospectif = Régime fiscal seul (simHyp absent).
export function baremeISRevente(hypotheses, simHyp) {
  const h = hypotheses || {};
  const s = simHyp || {};
  return {
    taux: parseNum(s.taux_is || h.taux_is) / 100,
    seuil: parseNum(s.taux_is_seuil || h.taux_is_seuil) || 42500,
  };
}

// IS progressif d'un résultat : nul si résultat ≤ 0 (ou non numérique) ; taux réduit jusqu'au seuil, 25 % sur la tranche au-delà.
export function impotBaremeIS(resultat, bareme) {
  if (!(resultat > 0)) return 0;
  const { taux, seuil } = bareme;
  return resultat <= seuil ? resultat * taux : seuil * taux + (resultat - seuil) * TAUX_IS_NORMAL;
}

export function valeurOrigineImmobilisee(bien) {
  const b = bien || {};
  return parseNum(b.prix_achat);
}

// Amortissements comptables cumulés par année (Map annee → cumul). An.0 = 0. Projection : `amort_cumules` du moteur (Sprint 36) ;
// repli (Rétrospectif) : somme des dotations observées An.1…An.n, même convention que le Détail de Plus-value (Sprint 36).
export function amortCumulesParAnnee(results) {
  const rows = (results || []).filter((r) => r && r.annee >= 0).slice().sort((a, b) => a.annee - b.annee);
  const out = new Map();
  let repli = 0;
  for (const r of rows) {
    if (r.annee > 0) repli += parseNum(r.dotation_amort) || 0;
    const moteur = typeof r.amort_cumules === "number" && Number.isFinite(r.amort_cumules) ? r.amort_cumules : null;
    out.set(r.annee, r.annee === 0 ? 0 : (moteur !== null ? moteur : repli));
  }
  return out;
}

// Pour une ligne de résultats : { vnc, resultatExceptionnel, impot } (null si la valeur vénale n'existe pas).
export function fiscaliteRevente(r, origine, cumulAmort, bareme) {
  const vv = r && typeof r.valeur_venale === "number" && Number.isFinite(r.valeur_venale) ? r.valeur_venale : null;
  const cumul = cumulAmort || 0;
  const vnc = origine - cumul;
  if (vv === null) return { vnc, resultatExceptionnel: null, impot: null };
  const resultatExceptionnel = vv - vnc;
  return { vnc, resultatExceptionnel, impot: impotBaremeIS(resultatExceptionnel, bareme) };
}
