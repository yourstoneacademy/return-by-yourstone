// Sprint 24B — calculs d'affichage « Hypothèse Simulation » + persistance de charges_mensuelles et du 0 explicite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chargesAnnuellesEstimees, loyerMensuelCC } from "../hypothesesSimulation.js";
import { computeSimulation } from "../../engine/computeSimulation.js";
import { translateScenarioPatch } from "../studyActions.js";

const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };

// ── A. Charges annuelles estimées ────────────────────────────────────────────
test("A. jeu du brief : charges 4 000 + travaux récurrents 600 = 4 600", () => {
  assert.equal(chargesAnnuellesEstimees(4000, "600"), 4600);
});
test("A. zéros, vides, décimaux, invalides : jamais NaN", () => {
  assert.equal(chargesAnnuellesEstimees(4000, "0"), 4000);
  assert.equal(chargesAnnuellesEstimees(4000, ""), 4000);
  assert.equal(chargesAnnuellesEstimees(4000, undefined), 4000);
  assert.equal(chargesAnnuellesEstimees(4000, "abc"), 4000);
  assert.equal(chargesAnnuellesEstimees(0, "600"), 600);
  assert.equal(chargesAnnuellesEstimees(4000.5, "599,5"), 4600);
});
test("A. même source de vérité que le moteur : total affiché An.1 = charges_exploit du moteur", () => {
  const bien = { prix_achat: "200000", frais_notaire: "0", travaux_acquisition: "0", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [] };
  const sim = { duree_projection: 2, loyer_initial: "900", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "600",
    charges_copro_initiales: "1500", assurance_pno_initiale: "300", honoraires_gerance_initiales: "1200", gli_initiales: "400", taxe_fonciere_initiale: "600", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: 15, taux_is_seuil: 42500 };
  const an1 = computeSimulation(bien, sim, hyp)[1];
  assert.equal(chargesAnnuellesEstimees(4000, sim.travaux_annuels), 4600);
  assert.equal(an1.charges_exploit, 4600);
  const loyerNet = 900 * 12 * (1 - 0.05);
  assert.ok(Math.abs((loyerNet - chargesAnnuellesEstimees(4000, "600")) - an1.ebe) < 1e-9); // EBE estimé = loyers − total (travaux comptés une fois)
});
test("A. ancien modèle (pourcentage) : même cohérence avec le moteur", () => {
  const bien = { prix_achat: "200000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [] };
  const sim = { duree_projection: 2, loyer_initial: "900", revalorisation_loyer: 0, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "600", dotation_amort: "", taux_is: 15, taux_is_seuil: 42500 };
  const an1 = computeSimulation(bien, sim, hyp)[1];
  const loyerNet = 900 * 12 * 0.95;
  assert.ok(Math.abs(chargesAnnuellesEstimees(loyerNet * 0.30, "600") - an1.charges_exploit) < 1e-9);
});

// ── D. Loyer CC ──────────────────────────────────────────────────────────────
test("D. jeu du brief : HC 900 + charges 100 = CC 1 000", () => {
  assert.deepEqual(loyerMensuelCC("900", "100"), { hc: 900, charges: 100, cc: 1000, renseigne: true });
});
test("D. valeurs nulles / vides / décimales / invalides : jamais NaN ni undefined", () => {
  assert.equal(loyerMensuelCC("900", "").cc, 900);
  assert.equal(loyerMensuelCC("", "100").cc, 100);
  assert.equal(loyerMensuelCC("", "").renseigne, false);
  assert.equal(loyerMensuelCC(undefined, undefined).cc, 0);
  assert.equal(loyerMensuelCC("0", "0").renseigne, true);
  assert.equal(loyerMensuelCC("0", "0").cc, 0);
  assert.equal(loyerMensuelCC("850,50", "49,5").cc, 900);
  assert.equal(loyerMensuelCC("abc", "100").cc, 100);
  for (const [a, b] of [["", ""], ["x", "y"], [null, null]]) assert.ok(Number.isFinite(loyerMensuelCC(a, b).cc));
});
// Sprint 24B (historique) : « le loyer CC n'entre dans aucun calcul : résultat identique avec ou sans charges mensuelles ».
// SUPERSÉ au Sprint 24C par arbitrage du fondateur : le loyer CC est la base des revenus locatifs en Projection.
test("D. [adapté Sprint 24C] le loyer CC alimente les revenus : produits = (HC + charges) × 12 ; charges d'exploitation inchangées", () => {
  const bien = { prix_achat: "200000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [] };
  const sim = { duree_projection: 5, loyer_initial: "900", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "600", dotation_amort: "", taux_is: 15, taux_is_seuil: 42500 };
  const sans = computeSimulation(bien, sim, hyp), avec = computeSimulation(bien, { ...sim, charges_mensuelles: "250" }, hyp);
  assert.ok(Math.abs(avec[1].produits - (900 + 250) * 12 * 0.95) < 1e-9);
  assert.ok(Math.abs(sans[1].produits - 900 * 12 * 0.95) < 1e-9);
  assert.equal(avec[1].charges_exploit, sans[1].charges_exploit);   // les charges ne sont ni déduites ni ajoutées une seconde fois
});test("D. charges_mensuelles est traduite vers le domaine (clé connue, non ignorée)", () => {
  assert.deepEqual(translateScenarioPatch({ charges_mensuelles: "100" }), { chargesMensuelles: "100" });
});
