import { test } from "node:test";
import assert from "node:assert/strict";
import { createPeriode } from "../periode.js";

test("createPeriode — création d'une donnée annuelle valide : { annee, donnees }", () => {
  const p = createPeriode({ annee: 2026, donnees: { loyers_hc: "9600" } });
  assert.deepEqual(Object.keys(p).sort(), ["annee", "donnees"]);
  assert.equal(typeof p.annee, "number");
  assert.equal(typeof p.donnees, "object");
});

test("createPeriode — conserve exactement `annee` (numérique ou chaîne numérique legacy)", () => {
  assert.equal(createPeriode({ annee: 2026, donnees: {} }).annee, 2026);
  assert.equal(createPeriode({ annee: 0, donnees: {} }).annee, 0);
  assert.equal(createPeriode({ annee: "3", donnees: {} }).annee, 3);
});

test("createPeriode — conserve exactement `donnees` (pas de nettoyage, pas de 0 ajoutés, copie non partagée)", () => {
  const donnees = { loyers_hc: "", charges: "120", extra: null };
  const p = createPeriode({ annee: 1, donnees });
  assert.deepEqual(p.donnees, donnees);
  assert.notEqual(p.donnees, donnees);
  donnees.loyers_hc = "mutated";
  assert.equal(p.donnees.loyers_hc, "");
});

test("createPeriode — `donnees` absent donne un objet vide (donnée manquante ≠ zéro)", () => {
  assert.deepEqual(createPeriode({ annee: 1 }).donnees, {});
});

test("createPeriode — année invalide lève une erreur explicite", () => {
  for (const annee of [undefined, null, "", "  ", "abc", NaN, Infinity, true, [], {}]) {
    assert.throws(() => createPeriode({ annee, donnees: {} }), /Periode: 'annee'/, `annee=${String(annee)}`);
  }
  assert.throws(() => createPeriode(), /Periode: 'annee'/);
});

test("createPeriode — `donnees` invalide lève une erreur explicite", () => {
  for (const donnees of [null, "abc", 12, true, []]) {
    assert.throws(() => createPeriode({ annee: 1, donnees }), /Periode: 'donnees'/, `donnees=${JSON.stringify(donnees)}`);
  }
});
