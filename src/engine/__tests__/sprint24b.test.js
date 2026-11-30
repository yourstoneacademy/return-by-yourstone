// Sprint 24B — coût total d'acquisition (source unique) et dotation explicite (0 ≠ absence).
import { test } from "node:test";
import assert from "node:assert/strict";
import { coutTotalAcquisition, detailCoutAcquisition } from "../coutAcquisition.js";
import { dotationSaisieExplicite, resoudreDotationAnnuelle } from "../dotationAmort.js";
import { computeSimulation } from "../computeSimulation.js";
import { computeAllYears } from "../computeAllYears.js";
import { detectAnomalies } from "../detectAnomalies.js";

const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const bien = (o = {}) => ({ prix_achat: "210000", frais_notaire: "0", travaux_acquisition: "12000", valeur_mobilier: "5000",
  valeur_venale_acquisition: "210000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [], ...o });
const sim = (o = {}) => ({ duree_projection: 3, loyer_initial: "900", revalorisation_loyer: 0, taux_vacance: 0, charges_pct_loyers: 30,
  travaux_annuels: "600", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: 15, taux_is_seuil: 42500, ...o });

// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI validée par le fondateur — coût d'acquisition = prix d'achat FAI + frais de notaire + travaux à l'acquisition.
// Les frais d'agence et le mobilier sont INFORMATIFS (déjà compris dans le prix FAI) : retournés par le détail, jamais ajoutés au total. Les tests de ce bloc
// décrivaient la règle « mobilier / agence additionnés » (Sprints 24B/24C) ; ils sont remplacés ci-dessous par leur équivalent sous la règle FAI.
// ── C. Coût d'acquisition ────────────────────────────────────────────────────
test("C. jeu du brief (règle FAI) : 210 000 + notaire 0 + travaux 12 000 = 222 000 ; le mobilier de 5 000 € n'est PAS ajouté (informatif)", () => {
  assert.equal(coutTotalAcquisition(bien()), 222000);
  assert.deepEqual(detailCoutAcquisition(bien()), { prix: 210000, fraisAgence: 0, fraisNotaire: 0, travaux: 12000, mobilier: 5000, total: 222000 } /* agence et mobilier restent retournés pour information */);
});
test("C. avec frais de notaire : chaque composante une seule fois", () => {
  assert.equal(coutTotalAcquisition(bien({ frais_notaire: "16 800" })), 238800);
});
test("C. zéros, vides, absents, décimaux, saisies invalides : jamais NaN ; le mobilier n'a aucun effet", () => {
  assert.equal(coutTotalAcquisition(bien({ travaux_acquisition: "0", valeur_mobilier: "0" })), 210000);
  assert.equal(coutTotalAcquisition(bien({ travaux_acquisition: "", valeur_mobilier: "" })), 210000);
  assert.equal(coutTotalAcquisition({ prix_achat: "100000" }), 100000);
  assert.equal(coutTotalAcquisition({}), 0);
  assert.equal(coutTotalAcquisition(undefined), 0);
  assert.equal(coutTotalAcquisition(bien({ valeur_mobilier: "2500,50" })), 222000);
  assert.equal(coutTotalAcquisition(bien({ valeur_mobilier: "abc" })), 222000);
});
// Historique : 24B « agence = information » → 24C « agence ajoutée (prix net vendeur) » → Sprint 44 : prix FAI, agence de nouveau INFORMATIVE (déjà dans le prix).
test("C. [Sprint 44] frais d'agence : informatifs, jamais ajoutés au coût d'acquisition", () => {
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "9000" })), 222000);
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "" })), coutTotalAcquisition(bien({ frais_agence: "9000" })));
});
test("C. aval Projection : rendement brut utilise le coût d'acquisition (règle FAI), indépendant du mobilier", () => {
  const r = computeSimulation(bien(), sim(), hyp);
  assert.ok(Math.abs(r[1].rendement_brut - (900 * 12) / 222000) < 1e-12);
  const sansMob = computeSimulation(bien({ valeur_mobilier: "" }), sim(), hyp);
  assert.ok(Math.abs(sansMob[1].rendement_brut - (900 * 12) / 222000) < 1e-12);
});
test("C. aval Rétrospectif : rendement brut basé sur le coût total corrigé", () => {
  const annees = { 1: { loyers_hc: "10800", charges_copro: "", travaux: "", assurance_pno: "", honoraires_gerance: "", gli: "", taxe_fonciere: "", dotation_amortissement: "0", interets_emprunt: "0", adi: "0", capital_rembourse_saisi: "0", is: "0", charges_encaissees: "", autres_produits: "" } };
  const r = computeAllYears(bien(), annees, hyp);
  const an1 = r.find((x) => x.annee === 1);
  assert.ok(Math.abs(an1.rendement_brut - 10800 / 222000) < 1e-12);   // Sprint 44 : 222 000 (mobilier informatif)
});
test("C. detectAnomalies : « emprunté > coût total » compare au coût total corrigé", () => {
  const prets = [{ montant_emprunt: "225000", taux_emprunt: "3", duree_emprunt: "20" }];
  const trouve = (b) => detectAnomalies(b, {}, hyp).some((a) => /supérieur au coût total/.test(a.msg));
  // Sprint 44 : le coût d'acquisition (222 000) ne contient plus le mobilier : même verdict avec ou sans mobilier.
  assert.equal(trouve(bien({ valeur_mobilier: "", prets })), true);   // 225 000 > 222 000
  assert.equal(trouve(bien({ prets })), true);                         // 225 000 > 222 000 (le mobilier de 5 000 € n'élargit plus le plafond)
  assert.equal(trouve(bien({ prets: [{ montant_emprunt: "221000", taux_emprunt: "3", duree_emprunt: "20" }] })), false);   // 221 000 < 222 000
});

// ── B. Dotation aux amortissements ───────────────────────────────────────────
test("B. dotationSaisieExplicite — absence ≠ zéro ; non numérique = absence", () => {
  for (const v of [undefined, null, "", "   ", "abc", "12abc", "--"]) assert.equal(dotationSaisieExplicite(v), null, JSON.stringify(v));
  for (const [v, n] of [["0", 0], [0, 0], ["0,0", 0], ["3 500", 3500], [" 3500 ", 3500], ["1234,56", 1234.56], [3500, 3500]]) assert.equal(dotationSaisieExplicite(v), n, JSON.stringify(v));
});
test("B. jeu du brief : théorique 3 500, saisie explicite 0 → valeur utilisée 0", () => {
  assert.deepEqual(resoudreDotationAnnuelle("0", 3500), { valeur: 0, source: "saisie" });
  assert.deepEqual(resoudreDotationAnnuelle(0, 3500), { valeur: 0, source: "saisie" });
  assert.deepEqual(resoudreDotationAnnuelle("", 3500), { valeur: 3500, source: "theorique" });
  assert.deepEqual(resoudreDotationAnnuelle("abc", 3500), { valeur: 3500, source: "theorique" });
  assert.deepEqual(resoudreDotationAnnuelle("2000", 3500), { valeur: 2000, source: "saisie" });
});
// ADAPTATION JUSTIFIÉE (Sprint 36) : sur arbitrage du fondateur, la dotation de la Projection vient des composants d'amortissement
// (base saisie librement, 0 par défaut) ; l'ancienne hypothèse `dotation_amort` (saisie / théorique) n'alimente plus le moteur.
// Les fonctions dotationSaisieExplicite / resoudreDotationAnnuelle restent testées ci-dessus (conservées, plus utilisées par le moteur).
test("B. moteur (Sprint 36) : l'ancienne hypothèse dotation_amort est ignorée ; la dotation vient de la base amortissable par composants", () => {
  const b = bien({ prix_achat: "175000", travaux_acquisition: "0", valeur_mobilier: "" });
  const leg = [{ id: "u", label: "Unique", pct: 100, duree: 25 }];
  const base = computeSimulation(b, sim({ dotation_amort: "2000", base_amortissable: "140000", amort_composants: leg }), hyp);
  assert.equal(base[1].dotation_amort, 5600);                  // 140000 × 100 % / 25, la saisie 2000 est sans effet
  const sansBase = computeSimulation(b, sim({ dotation_amort: "2000" }), hyp);
  assert.ok(sansBase.every((r) => r.dotation_amort === 0));    // base absente = 0 → dotation nulle
  assert.equal(sansBase[1].rex, sansBase[1].ebe);
  assert.ok(sansBase[1].is >= base[1].is);                      // moins d'amortissement ⇒ IS au moins égal
});
test("B. 0 reste 0 après un recalcul avec un autre paramètre modifié", () => {
  const b = bien({ valeur_mobilier: "" });
  const a = computeSimulation(b, sim({ dotation_amort: "0" }), hyp);
  const c = computeSimulation(b, sim({ dotation_amort: "0", loyer_initial: "1000", taux_vacance: 8 }), hyp);
  assert.ok(a.slice(1).every((r) => r.dotation_amort === 0) && c.slice(1).every((r) => r.dotation_amort === 0));
});
