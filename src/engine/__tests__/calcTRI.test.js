import { test } from "node:test";
import assert from "node:assert/strict";
import { calcTRI } from "../calcTRI.js";

test("calcTRI — cas non calculable : flux trop court", () => {
  assert.equal(calcTRI([-1000]), null);
  assert.equal(calcTRI([]), null);
});

test("calcTRI — cas non calculable : premier flux positif ou nul (pas d'investissement initial)", () => {
  assert.equal(calcTRI([0, 100, 100]), null);
  assert.equal(calcTRI([500, 100, 100]), null);
});

test("calcTRI — TRI connu sur un cas simple (investissement puis un seul retour)", () => {
  // -1000 aujourd'hui, +1100 dans un an => TRI = 10%
  const tri = calcTRI([-1000, 1100]);
  assert.ok(tri !== null);
  assert.ok(Math.abs(tri - 0.10) < 1e-6);
});

test("calcTRI — non calculable retourne null, pas 0 ni une erreur (état valide)", () => {
  assert.equal(typeof calcTRI([-1000]), "object"); // null est bien typeof 'object', pas une exception
});

test("calcTRI — déterminisme", () => {
  const flux = [-1000, 200, 300, 400, 500];
  assert.equal(calcTRI(flux), calcTRI(flux));
});
