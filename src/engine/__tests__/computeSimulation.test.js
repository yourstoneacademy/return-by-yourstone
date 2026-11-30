import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSimulation } from "../computeSimulation.js";

const bienAvecPret = {
  prix_achat: "160000", frais_notaire: "12800", travaux_acquisition: "0",
  valeur_venale_acquisition: "165000", duree_amortissement: 25,
  annee_achat: "2026", annee_exploitation: "2026",
  prets: [{ montant_emprunt: "160000", taux_emprunt: "3.8", duree_emprunt: "25", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" }],
};
const bienSansPret = { ...bienAvecPret, prets: [] };
const hypotheses = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const simHyp = { duree_projection: 10, loyer_initial: "650", revalorisation_loyer: 1.2, taux_vacance: 4, charges_pct_loyers: 28, travaux_annuels: "300" };

test("computeSimulation — Projection reste un mode distinct : results[].simule === true", () => {
  const results = computeSimulation(bienAvecPret, simHyp, hypotheses);
  assert.ok(results.every(r => r.simule === true));
});

test("computeSimulation — durée de projection pilote le nombre d'années générées (An.0 + durée)", () => {
  const results = computeSimulation(bienAvecPret, { ...simHyp, duree_projection: 7 }, hypotheses);
  assert.equal(results.length, 8); // An.0 à An.7
  assert.equal(results[results.length - 1].annee, 7);
});

test("computeSimulation — avec prêt structuré, capital emprunté (An.0) ≠ capital remboursé (An.1)", () => {
  const results = computeSimulation(bienAvecPret, simHyp, hypotheses);
  const an0 = results.find(r => r.annee === 0);
  const an1 = results.find(r => r.annee === 1);
  assert.notEqual(an0.capital_rembourse, an1.capital_rembourse);
});

test("computeSimulation — repli manuel (interets_annee1/capital_annee1) quand aucun prêt structuré", () => {
  const simHypFallback = { ...simHyp, interets_annee1: "5600", capital_annee1: "4200" };
  const results = computeSimulation(bienSansPret, simHypFallback, hypotheses);
  const an1 = results.find(r => r.annee === 1);
  assert.ok(an1.interets > 0);
  assert.ok(an1.capital_rembourse > 0);
});

test("computeSimulation — sans prêt ET sans repli manuel : financement nul, calcul reste déterminé", () => {
  const results = computeSimulation(bienSansPret, simHyp, hypotheses); // pas de interets_annee1/capital_annee1
  const an1 = results.find(r => r.annee === 1);
  assert.equal(an1.interets, 0);
  assert.equal(an1.capital_rembourse, 0);
});

test("computeSimulation — surcharge fiscale scénario (simHyp.taux_is) prend le pas sur hypotheses.taux_is", () => {
  // Loyer élevé + charges faibles pour garantir un RCAI positif (l'IS n'est
  // calculé que si rcai>0) et ainsi rendre la surcharge observable.
  const rentable = { ...simHyp, loyer_initial: "3000", charges_pct_loyers: 10, travaux_annuels: 0 };
  const base = computeSimulation(bienAvecPret, rentable, hypotheses);
  const surcharge = computeSimulation(bienAvecPret, { ...rentable, taux_is: "25" }, hypotheses);
  const isBase = base.find(r => r.annee === 1).is;
  const isSurcharge = surcharge.find(r => r.annee === 1).is;
  assert.ok(isBase > 0, "précondition : RCAI positif attendu pour que l'IS soit non nul");
  assert.notEqual(isBase, isSurcharge);
});

test("computeSimulation — déterminisme : mêmes entrées, mêmes résultats", () => {
  const r1 = computeSimulation(bienAvecPret, simHyp, hypotheses);
  const r2 = computeSimulation(bienAvecPret, simHyp, hypotheses);
  assert.deepEqual(r1, r2);
});
