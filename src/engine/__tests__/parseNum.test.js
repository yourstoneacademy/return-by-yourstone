import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNum } from "../parseNum.js";

test("parseNum — formats numériques français (espace/virgule)", () => {
  assert.equal(parseNum("1 234,56"), 1234.56);
  assert.equal(parseNum("1\u00A0000"), 1000);
  assert.equal(parseNum("42"), 42);
  assert.equal(parseNum("-7,5"), -7.5);
});

test("parseNum — valeur manquante/non numérique retombe sur 0 (comportement existant, pas une invention)", () => {
  assert.equal(parseNum(""), 0);
  assert.equal(parseNum("abc"), 0);
  assert.equal(parseNum(null), 0);
  assert.equal(parseNum(undefined), 0);
});

test("parseNum — zéro explicite distingué en amont par le domaine, pas ici (pas la responsabilité du moteur)", () => {
  // Le moteur coerce toujours "" -> 0 : c'est le comportement legacy exact,
  // préservé tel quel. La distinction "donnée manquante ≠ zéro" est portée
  // par le Domain (Periode.donnees garde "" tel quel), pas par cette
  // fonction utilitaire de parsing bas niveau.
  assert.equal(parseNum(""), parseNum("0"));
});
