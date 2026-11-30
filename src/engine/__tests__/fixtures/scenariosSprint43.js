// Sprint 43 — scénarios de non-régression (données pures). Sprint 44 : la référence est désormais `reference_sprint43.json`, générée avec le moteur de l'archive Sprint 43
// (taux 0 % corrigé, AVANT la règle FAI) sur exactement ces scénarios : taux positifs, taux 0 %, taux ABSENT, données incomplètes. Le moteur Sprint 44 doit la reproduire à l'identique.
// ADAPTATION JUSTIFIÉE (Sprint 44) : `frais_agence` passe de "8000" à "" dans ces scénarios. Avec la règle FAI les frais d'agence sont informatifs : à agence vide, le moteur Sprint 44
// ne diffère du Sprint 43 que par la règle FAI elle-même (nulle ici) — la référence prouve donc que le Sprint 43 (prêts, CRD, annuités, ADI, DSCR) est conservé. L'indépendance
// vis-à-vis de l'agence et du mobilier est testée à part (sprint44.test.js).
const P = (cap, duree, taux, adi = "0", fc = "0", fd = "0", id = "p") => ({ id, label: id, montant_emprunt: cap, duree_emprunt: duree, taux_emprunt: taux, taux_adi: adi, frais_caution: fc, frais_dossier: fd });
const bien = (prets) => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "", valeur_venale_acquisition: "205000", annee_achat: "2024", annee_exploitation: "2024", prets });
export const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
export const SIM = { duree_projection: 25, loyer_initial: "1500", revalorisation_loyer: 1, taux_vacance: 3, charges_pct_loyers: 30 };
const Y = (o = {}) => ({ loyers_hc: "18000", charges_copro: "500", assurance_pno: "120", honoraires_gerance: "400", gli: "100", taxe_fonciere: "600", dotation_amortissement: "3000", interets_emprunt: "2300", adi: "", capital_rembourse_saisi: "2965", is: "", ...o });
export const ANNEES = { 1: Y(), 2: Y(), 3: Y({ loyers_hc: "18500" }), 4: Y(), 5: Y({ travaux: "1200" }) };
export const SCENARIOS = {
  taux_positif_adi: bien([P("150000", "20", "3.5", "0.3", "1800", "900", "p1")]),
  deux_prets_positifs: bien([P("150000", "20", "3.5", "0.3", "1800", "900", "p1"), P("40000", "10", "2", "0.2", "400", "300", "p2")]),
  taux_negatif: bien([P("100000", "15", "-1", "0", "0", "0", "p1")]),
  taux_absent_sans_adi: bien([P("40000", "10", "", "0", "0", "0", "p1")]),
  taux_absent_avec_adi: bien([P("40000", "10", "", "0.3", "0", "0", "p1")]),
  taux_non_numerique: bien([P("40000", "10", "abc", "0.3", "0", "0", "p1")]),
  positif_plus_taux_absent: bien([P("150000", "20", "3.5", "0.3", "0", "0", "p1"), P("40000", "10", "", "0.3", "0", "0", "p2")]),
  capital_absent: bien([P("", "10", "0", "0.3", "0", "0", "p1")]),
  duree_absente: bien([P("40000", "", "3.5", "0.3", "0", "0", "p1")]),
  duree_nulle: bien([P("40000", "0", "3.5", "0.3", "0", "0", "p1")]),
  sans_pret: bien([]),
  // Sprint 43 (conservé au Sprint 44) : prêts à taux 0 %
  taux_zero: bien([P("40000", "10", "0", "0", "0", "0", "p1")]),
  taux_zero_adi: bien([P("40000", "10", "0", "0.3", "300", "200", "p1")]),
  positif_plus_zero: bien([P("150000", "20", "3.5", "0.3", "1800", "900", "p1"), P("40000", "10", "0", "0", "400", "300", "p2")]),
};
