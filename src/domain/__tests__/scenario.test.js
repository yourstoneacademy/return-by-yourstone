import { test } from "node:test";
import assert from "node:assert/strict";
import { createScenario, createRevente, REVENTE_MODES } from "../scenario.js";
import { createEtude, MODES } from "../etude.js";

test("createRevente — valeurs par défaut : mode 'revalorisation', champs vides", () => {
  const revente = createRevente();
  assert.equal(revente.mode, REVENTE_MODES.REVALORISATION);
  assert.equal(revente.prixRevente, "");
  assert.equal(revente.tauxRevalorisation, "");
});

test("createRevente — mode 'prix_saisi' avec un prix explicite", () => {
  const revente = createRevente({ mode: REVENTE_MODES.PRIX_SAISI, prixRevente: 250000 });
  assert.equal(revente.mode, "prix_saisi");
  assert.equal(revente.prixRevente, 250000);
});

test("createScenario — porte toujours un sous-objet revente (jamais absent)", () => {
  const scenario = createScenario();
  assert.ok("revente" in scenario);
  assert.deepEqual(scenario.revente, { mode: "revalorisation", prixRevente: "", tauxRevalorisation: "" });
});

test("createScenario — un revente partiellement fourni est complété par les défauts", () => {
  const scenario = createScenario({ revente: { mode: "prix_saisi", prixRevente: "300000" } });
  assert.deepEqual(scenario.revente, { mode: "prix_saisi", prixRevente: "300000", tauxRevalorisation: "" });
});

test("Étude Projection porte bien Scenario.revente avec ses défauts", () => {
  const etude = createEtude({ id: "e1", mode: MODES.PROJECTION });
  assert.deepEqual(etude.scenario.revente, { mode: "revalorisation", prixRevente: "", tauxRevalorisation: "" });
});

test("revente ne modifie aucun autre champ de Scenario (isolation)", () => {
  const s1 = createScenario({ dureeProjection: 15 });
  const s2 = createScenario({ dureeProjection: 15, revente: { mode: "prix_saisi", prixRevente: "200000" } });
  assert.equal(s1.dureeProjection, s2.dureeProjection);
  assert.equal(s1.loyerInitial, s2.loyerInitial);
  assert.notDeepEqual(s1.revente, s2.revente);
});

test("valeur vénale (résultat calculé) et prix de revente du scénario (donnée d'entrée) restent deux concepts distincts", () => {
  // Ce test formalise la distinction demandée par le sprint : revente est
  // une DONNÉE D'ENTRÉE du Domain, jamais un résultat calculé — Scenario
  // (comme tout le Domain) ne porte aucun champ "resultat"/"valeur_venale".
  const scenario = createScenario({ revente: { mode: "prix_saisi", prixRevente: "250000" } });
  assert.equal("valeurVenale" in scenario, false);
  assert.equal("valeur_venale" in scenario, false);
  assert.equal(scenario.revente.prixRevente, "250000");
});
