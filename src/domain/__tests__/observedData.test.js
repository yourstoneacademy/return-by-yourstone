import { test } from "node:test";
import assert from "node:assert/strict";
import { createObservedData, withPeriode, removePeriode, getPeriode } from "../observedData.js";

test("removePeriode — retire uniquement la période ciblée, les autres restent intactes", () => {
  let od = createObservedData({ periodes: [{ annee: 1, donnees: { loyers_hc: "9600" } }, { annee: 2, donnees: { loyers_hc: "9800" } }] });
  od = removePeriode(od, 1);
  assert.equal(od.periodes.length, 1);
  assert.equal(od.periodes[0].annee, 2);
  assert.equal(getPeriode(od, 1), null);
  assert.deepEqual(getPeriode(od, 2).donnees, { loyers_hc: "9800" });
});

test("removePeriode — aucune réindexation des périodes restantes (numéros conservés tels quels)", () => {
  let od = createObservedData({ periodes: [{ annee: 1, donnees: {} }, { annee: 2, donnees: {} }, { annee: 4, donnees: {} }] });
  od = removePeriode(od, 2);
  assert.deepEqual(od.periodes.map((p) => p.annee), [1, 4]); // pas [1,2] : 4 reste 4, pas renuméroté en 2
});

test("removePeriode — retirer un index inexistant ne modifie rien (pas d'effet de bord)", () => {
  let od = createObservedData({ periodes: [{ annee: 1, donnees: { loyers_hc: "1" } }] });
  const next = removePeriode(od, 99);
  assert.deepEqual(next.periodes, od.periodes);
});

test("removePeriode — retirer la dernière période restante donne un ObservedData vide, pas une erreur", () => {
  let od = createObservedData({ periodes: [{ annee: 1, donnees: {} }] });
  od = removePeriode(od, 1);
  assert.deepEqual(od.periodes, []);
});

test("removePeriode est bien l'opération symétrique de withPeriode (ajout puis retrait = état initial)", () => {
  const od0 = createObservedData({ periodes: [{ annee: 1, donnees: { loyers_hc: "9600" } }] });
  const od1 = withPeriode(od0, { annee: 2, donnees: { loyers_hc: "9800" } });
  const od2 = removePeriode(od1, 2);
  assert.deepEqual(od2, od0);
});
