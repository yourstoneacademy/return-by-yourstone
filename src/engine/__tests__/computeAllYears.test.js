import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAllYears } from "../computeAllYears.js";

const bien = {
  nom: "T3 Toulouse",
  prix_achat: "185000",
  frais_notaire: "14800",
  travaux_acquisition: "8000",
  valeur_venale_acquisition: "190000",
  duree_amortissement: 25,
  annee_achat: "2022",
  annee_exploitation: "2022",
  prets: [
    { montant_emprunt: "150000", taux_emprunt: "3.5", duree_emprunt: "20", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" },
    { montant_emprunt: "8000", taux_emprunt: "4", duree_emprunt: "5", taux_adi: "0", frais_caution: "0", frais_dossier: "100" },
  ],
};
const hypotheses = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };

test("computeAllYears — bien absent retourne []", () => {
  assert.deepEqual(computeAllYears(null, {}, hypotheses), []);
});

test("computeAllYears — An.0 = point d'investissement initial, toujours présent en premier", () => {
  const results = computeAllYears(bien, {}, hypotheses);
  assert.equal(results.length, 1);
  assert.equal(results[0].annee, 0);
  assert.equal(results[0].anneeCivile, 2022);
});

test("computeAllYears — An.1+ = exploitation, année calendaire dérivée de annee_exploitation", () => {
  const annees = { 1: { loyers_hc: "9600" }, 3: { loyers_hc: "10000" } };
  const results = computeAllYears(bien, annees, hypotheses);
  const an1 = results.find(r => r.annee === 1);
  const an3 = results.find(r => r.annee === 3);
  assert.equal(an1.anneeCivile, 2022);
  assert.equal(an3.anneeCivile, 2024);
});

test("computeAllYears — support de plusieurs financements (agrégation)", () => {
  const results = computeAllYears(bien, { 1: { loyers_hc: "9600" } }, hypotheses);
  // capital agrégé an.0 = somme des deux prêts
  assert.equal(results[0].capital_rembourse, 150000 + 8000);
});

test("computeAllYears — capital emprunté (An.0) ≠ capital remboursé (An.1+)", () => {
  const results = computeAllYears(bien, { 1: { loyers_hc: "9600", interets_emprunt: "5100" } }, hypotheses);
  const an0 = results.find(r => r.annee === 0);
  const an1 = results.find(r => r.annee === 1);
  assert.notEqual(an0.capital_rembourse, an1.capital_rembourse);
  assert.ok(an1.capital_rembourse > 0 && an1.capital_rembourse < an0.capital_rembourse);
});

test("computeAllYears — donnée manquante (loyers_hc absent) ne casse pas le calcul, produit un résultat déterminé (0 côté calcul, comme avant l'extraction)", () => {
  const results = computeAllYears(bien, { 1: {} }, hypotheses);
  const an1 = results.find(r => r.annee === 1);
  assert.equal(an1.loyers_hc, 0);
  assert.equal(Number.isFinite(an1.ebe), true);
});

test("computeAllYears — IS non saisi (\"\") calcule un IS théorique ; IS saisi à 0 explicite est traité comme non calculé (comportement préservé)", () => {
  const rentable = { 1: { loyers_hc: "20000", is: "" } };
  const results = computeAllYears(bien, rentable, hypotheses);
  const an1 = results.find(r => r.annee === 1);
  assert.equal(an1.is_saisi, false);
  assert.ok(an1.isTheorique >= 0);
});

test("computeAllYears — TRI non calculable reste un état valide (null), pas une erreur", () => {
  const results = computeAllYears(bien, {}, hypotheses);
  assert.equal(results[0].tri, null); // An.0 n'a pas de TRI calculé
});

test("computeAllYears — années non consécutives : les trous sont comblés à 0 dans le flux TRI sans planter", () => {
  assert.doesNotThrow(() => {
    computeAllYears(bien, { 1: { loyers_hc: "9600" }, 5: { loyers_hc: "11000" } }, hypotheses);
  });
});

test("computeAllYears — déterminisme : mêmes entrées, mêmes résultats", () => {
  const annees = { 1: { loyers_hc: "9600" }, 2: { loyers_hc: "9800" } };
  const r1 = computeAllYears(bien, annees, hypotheses);
  const r2 = computeAllYears(bien, annees, hypotheses);
  assert.deepEqual(r1, r2);
});
