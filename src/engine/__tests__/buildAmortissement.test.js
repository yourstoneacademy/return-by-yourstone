import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAmortissement } from "../buildAmortissement.js";

test("buildAmortissement — paramètre manquant retourne un tableau vide (état valide, pas une erreur)", () => {
  assert.deepEqual(buildAmortissement(0, 0.035, 20), []);
  // ADAPTATION JUSTIFIÉE (Sprint 43) : un taux de 0 % explicite est une valeur VALIDE (échéancier linéaire) ; seul un taux ABSENT (null / undefined / NaN)
  // reste « paramètre manquant ». Avant : `buildAmortissement(150000, 0, 20)` retournait [] (le 0 % était confondu avec un taux absent).
  assert.deepEqual(buildAmortissement(150000, null, 20), []);
  assert.deepEqual(buildAmortissement(150000, undefined, 20), []);
  assert.deepEqual(buildAmortissement(150000, NaN, 20), []);
  assert.equal(buildAmortissement(150000, 0, 20).length, 20);
  assert.deepEqual(buildAmortissement(150000, 0.035, 0), []);
});

test("buildAmortissement — nombre de lignes = durée en années (prêt soldé exactement à terme)", () => {
  const rows = buildAmortissement(150000, 0.035, 20);
  assert.equal(rows.length, 20);
  assert.equal(rows[rows.length - 1].annee, 20);
  assert.ok(rows[rows.length - 1].crd_fin < 0.02);
});

test("buildAmortissement — capital remboursé cumulé ≈ capital emprunté initial (règle : capital emprunté ≠ capital remboursé, mais leur somme doit s'y retrouver)", () => {
  const capital = 150000;
  const rows = buildAmortissement(capital, 0.035, 20);
  const totalRembourse = rows.reduce((s, r) => s + r.capital_rembourse, 0);
  assert.ok(Math.abs(totalRembourse - capital) < 1);
});

test("buildAmortissement — intérêts décroissants d'année en année (amortissement classique)", () => {
  const rows = buildAmortissement(150000, 0.035, 20);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].interets <= rows[i - 1].interets);
  }
});
