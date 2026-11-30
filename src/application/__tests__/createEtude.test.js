import { test } from "node:test";
import assert from "node:assert/strict";
import { createNewEtude } from "../createEtude.js";
import { MODES } from "../../domain/index.js";

test("createNewEtude — crée une Étude projection valide", () => {
  const etude = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  assert.equal(etude.mode, MODES.PROJECTION);
  assert.notEqual(etude.scenario, null);
  assert.equal(etude.observedData, null);
});

test("createNewEtude — crée une Étude rétrospective valide", () => {
  const etude = createNewEtude({ id: "e2", mode: MODES.RETROSPECTIVE });
  assert.equal(etude.mode, MODES.RETROSPECTIVE);
  assert.equal(etude.scenario, null);
  assert.notEqual(etude.observedData, null);
});

test("createNewEtude — propage l'erreur du Domain sur un mode invalide (pas de règle réinventée ici)", () => {
  assert.throws(() => createNewEtude({ id: "e3", mode: "brouillon" }), /mode invalide/);
});

test("createNewEtude — id manquant rejeté", () => {
  assert.throws(() => createNewEtude({ mode: MODES.PROJECTION }), /obligatoire/);
});
