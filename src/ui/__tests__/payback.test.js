// Sprint 25 — point mort en mois d'exploitation (fonction pure calculerPayback).
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerPayback } from "../payback.js";

test("franchissement intra-annuel : exemple 16 mois (cumul −12 000 → −2 000 → +4 000)", () => {
  const r = calculerPayback([-12000, -2000, 4000]);
  assert.equal(r.statut, "atteint");
  assert.equal(r.annee, 2);
  assert.equal(r.mois, 16);                  // 12 + 12 × 2 000 / 6 000 = 16
});
test("première année : −6 000 puis +6 000 → mois 6 ; exactement à zéro en fin d'année → 12 × a mois", () => {
  assert.equal(calculerPayback([-6000, 0]).mois, 12);
  assert.equal(calculerPayback([-6000, 0]).annee, 1);
  assert.equal(calculerPayback([-6000, -3000, 0]).mois, 24);
  assert.equal(calculerPayback([-6000, 6000]).mois, 6);
});
test("arrondi au mois SUPÉRIEUR, minimum 1 mois", () => {
  assert.equal(calculerPayback([-1000, 200]).mois, 10);          // 12 × 1000 / 1200 = 10 exactement
  assert.equal(calculerPayback([-1000, 1100]).mois, 6);          // 12 × 1000 / 2100 = 5,71… → 6
  assert.equal(calculerPayback([-1000, 100000]).mois, 1);        // 0,12… → 1
  assert.equal(calculerPayback([-1000, 400]).mois, 9);           // −1000 → +400 : 12 × 1000 / 1400 = 8,57… → 9
});
test("jamais atteint sur l'horizon", () => {
  assert.deepEqual(calculerPayback([-5000, -3000, -1000]), { statut: "non_atteint" });
  assert.deepEqual(calculerPayback([-5000]), { statut: "non_atteint" });
});
test("déjà atteint dès l'année 0 (CAF cumulée de départ ≥ 0) : aucune durée artificielle", () => {
  assert.deepEqual(calculerPayback([0, 500]), { statut: "deja" });
  assert.deepEqual(calculerPayback([2000, 1000]), { statut: "deja" });
});
test("premier franchissement retenu ; valeurs vides ou invalides traitées comme 0 sans NaN", () => {
  const r = calculerPayback([-1000, 500, -200, 3000]);
  assert.equal(r.annee, 1); assert.equal(r.mois, 8);              // −1 000 → +500 : 12 × 1000 / 1500 = 8 ; le retour en négatif ensuite n'annule pas le premier franchissement
  assert.deepEqual(calculerPayback(["", "x"]), { statut: "deja" });
  assert.equal(calculerPayback([]), null);
  assert.equal(calculerPayback(undefined), null);
});
