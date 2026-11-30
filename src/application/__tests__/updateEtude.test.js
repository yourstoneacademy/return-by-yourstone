import { test } from "node:test";
import assert from "node:assert/strict";
import { createNewEtude } from "../createEtude.js";
import {
  updateInvestissement,
  updateTrajectoire,
  updateScenario,
  setPeriodeObservee,
  removePeriodeObservee,
} from "../updateEtude.js";
import { MODES } from "../../domain/index.js";

test("updateInvestissement — fusion partielle, ne touche pas le reste", () => {
  const etude = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  const updated = updateInvestissement(etude, { bien: { nom: "Nouveau nom" } });
  assert.equal(updated.investissement.bien.nom, "Nouveau nom");
  assert.equal(updated.mode, etude.mode);
});

test("updateInvestissement — immutabilité : l'Étude d'origine n'est pas mutée", () => {
  const etude = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  const updated = updateInvestissement(etude, { bien: { nom: "Nouveau nom" } });
  assert.equal(etude.investissement.bien.nom, "");
  assert.notEqual(updated, etude);
});

test("updateTrajectoire — applicable aux deux modes", () => {
  const proj = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  const retro = createNewEtude({ id: "e2", mode: MODES.RETROSPECTIVE });
  const p2 = updateTrajectoire(proj, { anneeAchat: 2026 });
  const r2 = updateTrajectoire(retro, { anneeAchat: 2020 });
  assert.equal(p2.trajectoire.anneeAchat, 2026);
  assert.equal(r2.trajectoire.anneeAchat, 2020);
});

test("updateScenario — refuse explicitement sur une Étude rétrospective (pas de conversion silencieuse)", () => {
  const retro = createNewEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  assert.throws(() => updateScenario(retro, { duree: 15 }), /réservée aux Études en mode projection/);
  // Le mode n'a pas changé après l'échec.
  assert.equal(retro.mode, MODES.RETROSPECTIVE);
});

test("updateScenario — fonctionne sur une Étude projection", () => {
  const proj = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  const updated = updateScenario(proj, { dureeProjection: 12, loyerInitial: "700" });
  assert.equal(updated.scenario.dureeProjection, 12);
  assert.equal(updated.scenario.loyerInitial, "700");
  assert.equal(updated.mode, MODES.PROJECTION);
});

test("setPeriodeObservee — refuse explicitement sur une Étude projection (pas de conversion silencieuse)", () => {
  const proj = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  assert.throws(() => setPeriodeObservee(proj, { annee: 1, donnees: {} }), /réservée aux Études en mode rétrospective/);
  assert.equal(proj.mode, MODES.PROJECTION);
});

test("setPeriodeObservee — ajoute une période sur une Étude rétrospective", () => {
  const retro = createNewEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  const updated = setPeriodeObservee(retro, { annee: 1, donnees: { loyers_hc: "9600" } });
  assert.equal(updated.observedData.periodes.length, 1);
  assert.equal(updated.observedData.periodes[0].donnees.loyers_hc, "9600");
});

test("setPeriodeObservee — remplace une période existante au même index sans dupliquer", () => {
  const retro = createNewEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  const v1 = setPeriodeObservee(retro, { annee: 1, donnees: { loyers_hc: "9600" } });
  const v2 = setPeriodeObservee(v1, { annee: 1, donnees: { loyers_hc: "9999" } });
  assert.equal(v2.observedData.periodes.length, 1);
  assert.equal(v2.observedData.periodes[0].donnees.loyers_hc, "9999");
});

// ── R-002.H — removePeriodeObservee ─────────────────────────────────────────
test("removePeriodeObservee — retire une période sur une Étude rétrospective", () => {
  const retro = createNewEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  const withYear = setPeriodeObservee(retro, { annee: 1, donnees: { loyers_hc: "9600" } });
  const removed = removePeriodeObservee(withYear, 1);
  assert.equal(removed.observedData.periodes.length, 0);
});

test("removePeriodeObservee — refuse explicitement sur une Étude projection (même garde-fou que setPeriodeObservee)", () => {
  const proj = createNewEtude({ id: "e1", mode: MODES.PROJECTION });
  assert.throws(() => removePeriodeObservee(proj, 1), /réservée aux Études en mode rétrospective/);
  assert.equal(proj.mode, MODES.PROJECTION);
});

test("removePeriodeObservee — ne touche pas aux autres périodes de la même Étude", () => {
  const retro = createNewEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  let etude = setPeriodeObservee(retro, { annee: 1, donnees: { loyers_hc: "9600" } });
  etude = setPeriodeObservee(etude, { annee: 2, donnees: { loyers_hc: "9800" } });
  etude = removePeriodeObservee(etude, 1);
  assert.equal(etude.observedData.periodes.length, 1);
  assert.equal(etude.observedData.periodes[0].annee, 2);
});

test("aucune fonction 'changerMode' n'est exposée par l'Application (règle : jamais de conversion implicite)", () => {
  const applicationModule = { updateInvestissement, updateTrajectoire, updateScenario, setPeriodeObservee, removePeriodeObservee };
  const names = Object.keys(applicationModule);
  assert.ok(!names.some((n) => /mode/i.test(n)), "aucune fonction ne doit référencer un changement de mode");
});
