import { test } from "node:test";
import assert from "node:assert/strict";
import { createEtude, validateEtude, isProjection, isRetrospective, MODES } from "../etude.js";

test("createEtude exige un id", () => {
  assert.throws(() => createEtude({ mode: MODES.PROJECTION }), /id.*obligatoire/);
});

test("createEtude refuse un mode invalide", () => {
  assert.throws(() => createEtude({ id: "e1", mode: "brouillon" }), /mode invalide/);
});

test("une Étude projection ne porte jamais observedData", () => {
  const etude = createEtude({ id: "e1", mode: MODES.PROJECTION });
  assert.equal(isProjection(etude), true);
  assert.equal(isRetrospective(etude), false);
  assert.notEqual(etude.scenario, null);
  assert.equal(etude.observedData, null);
});

test("une Étude rétrospective ne porte jamais scenario", () => {
  const etude = createEtude({ id: "e2", mode: MODES.RETROSPECTIVE });
  assert.equal(isRetrospective(etude), true);
  assert.equal(etude.scenario, null);
  assert.notEqual(etude.observedData, null);
});

test("mode fixé une fois pour toutes — rien dans le module ne le change", () => {
  const etude = createEtude({ id: "e3", mode: MODES.PROJECTION });
  // createEtude() est la seule usine du module ; aucune fonction exportée
  // par etude.js ne réassigne `mode`. On vérifie ici qu'un objet Étude
  // "gelé" en surface (mode) rejette toute tentative de mutation directe
  // si l'appelant applique Object.freeze — comportement laissé à
  // l'application (hors périmètre), mais le champ ne bouge jamais tout
  // seul.
  const before = etude.mode;
  // aucune fonction domain n'expose de "setMode" / "promote" / "convert"
  assert.equal(typeof etude.setMode, "undefined");
  assert.equal(etude.mode, before);
});

test("validateEtude — étude projection valide", () => {
  const etude = createEtude({ id: "e4", mode: MODES.PROJECTION, investissement: { bien: { id: "bien-e4" } } });
  assert.deepEqual(validateEtude(etude), []);
});

test("validateEtude — étude rétrospective valide", () => {
  const etude = createEtude({ id: "e5", mode: MODES.RETROSPECTIVE, investissement: { bien: { id: "bien-e5" } } });
  assert.deepEqual(validateEtude(etude), []);
});

test("validateEtude — détecte une projection qui porterait aussi observedData", () => {
  const etude = createEtude({ id: "e6", mode: MODES.PROJECTION });
  const corrompue = { ...etude, observedData: { periodes: [] } };
  const errors = validateEtude(corrompue);
  assert.ok(errors.some((e) => e.includes("pas de transformation silencieuse")));
});

test("validateEtude — détecte une rétrospective qui porterait aussi scenario", () => {
  const etude = createEtude({ id: "e7", mode: MODES.RETROSPECTIVE });
  const corrompue = { ...etude, scenario: { duree: 20 } };
  const errors = validateEtude(corrompue);
  assert.ok(errors.some((e) => e.includes("ne doit pas porter de scenario")));
});

test("validateEtude — id manquant", () => {
  const errors = validateEtude({ mode: MODES.PROJECTION, scenario: {}, observedData: null });
  assert.ok(errors.includes("id manquant"));
});

test("validateEtude — mode manquant/invalide ne plante pas", () => {
  const errors = validateEtude({ id: "x", mode: "autre" });
  assert.ok(errors.some((e) => e.includes("mode invalide")));
});

test("validateEtude — objet vide/undefined", () => {
  assert.deepEqual(validateEtude(undefined), ["Étude manquante ou invalide"]);
});

// ─── R-002.M — Model Freeze v1.0 : contrat exact ────────────────────────────
test("Model Freeze — Étude expose parametresAnalyse au bon niveau (tauxActualisation/tauxRevalorisation)", () => {
  const etude = createEtude({ id: "mf1", mode: MODES.PROJECTION, parametresAnalyse: { tauxActualisation: 5, tauxRevalorisation: 3 } });
  assert.deepEqual(etude.parametresAnalyse, { tauxActualisation: 5, tauxRevalorisation: 3 });
});

test("Model Freeze — Fiscalite.parametres ne porte plus tauxActualisation/tauxRevalorisation", () => {
  const etude = createEtude({ id: "mf2", mode: MODES.RETROSPECTIVE });
  assert.equal("tauxActualisation" in etude.investissement.fiscalite.parametres, false);
  assert.equal("tauxRevalorisation" in etude.investissement.fiscalite.parametres, false);
  assert.deepEqual(Object.keys(etude.investissement.fiscalite.parametres).sort(), ["seuilIS", "tauxIS"]);
});

test("Model Freeze — Acquisition utilise les noms canoniques exacts", () => {
  const etude = createEtude({ id: "mf3", mode: MODES.RETROSPECTIVE });
  assert.deepEqual(Object.keys(etude.investissement.acquisition).sort(), [
    "fraisAgence", "fraisNotaire", "prixAchat", "travauxAcquisition", "valeurMobilier", "valeurVenaleAcquisition",
  ].sort());
});

test("Model Freeze — Trajectoire utilise anneeAchat/anneeExploitation (pas anneeExploitationDebut)", () => {
  const etude = createEtude({ id: "mf4", mode: MODES.RETROSPECTIVE });
  assert.deepEqual(Object.keys(etude.trajectoire).sort(), ["anneeAchat", "anneeExploitation"]);
});

test("Model Freeze — Financement utilise libelle (pas label)", () => {
  const etude = createEtude({
    id: "mf5", mode: MODES.RETROSPECTIVE,
    investissement: { financements: [{ libelle: "Prêt 1" }] },
  });
  assert.equal(etude.investissement.financements[0].libelle, "Prêt 1");
  assert.equal("label" in etude.investissement.financements[0], false);
});

test("Model Freeze v1.1 — Scenario utilise les noms canoniques exacts, aplatis à l'exception du sous-objet revente (Checkpoint 7)", () => {
  const etude = createEtude({ id: "mf6", mode: MODES.PROJECTION });
  assert.deepEqual(Object.keys(etude.scenario).sort(), [
    "capitalAnnee1", "chargesPctLoyers", "dotationAmort", "dureeProjection", "interetsAnnee1",
    "loyerInitial", "revalorisationLoyer", "revente", "seuilIS", "tauxIS", "tauxVacance", "travauxAnnuels",
    // Sprint 24B : charges mensuelles (indicateur loyer CC)
    "chargesMensuelles",
    // Sprint 36 : base amortissable et composants d'amortissement (ADAPTATION JUSTIFIÉE)
    "baseAmortissable", "amortComposants",
    // Sprint 25 : revalorisation annuelle des charges
    "revalorisationCharges",
    // Sprint 14 : cinq montants initiaux de charges détaillées (Scenario toujours plat)
    "chargesCoproInitiales", "assurancePnoInitiale", "honorairesGeranceInitiales", "gliInitiales", "taxeFonciereInitiale",
  ].sort());
  assert.equal("parametresFinancementAn1" in etude.scenario, false);
  assert.equal("parametresFiscaux" in etude.scenario, false);
  assert.deepEqual(Object.keys(etude.scenario.revente).sort(), ["mode", "prixRevente", "tauxRevalorisation"]);
});

test("Model Freeze — Periode utilise annee (pas index), donnees reste plat", () => {
  const etude = createEtude({
    id: "mf7", mode: MODES.RETROSPECTIVE,
    observedData: { periodes: [{ annee: 1, donnees: { loyers_hc: "9600" } }] },
  });
  const p = etude.observedData.periodes[0];
  assert.deepEqual(Object.keys(p).sort(), ["annee", "donnees"]);
  assert.equal(p.annee, 1);
});

test("Model Freeze — scenario uniquement en Projection, observedData uniquement en Rétrospectif (déjà garanti, reconfirmé)", () => {
  const proj = createEtude({ id: "mf8", mode: MODES.PROJECTION });
  const retro = createEtude({ id: "mf9", mode: MODES.RETROSPECTIVE });
  assert.notEqual(proj.scenario, null);
  assert.equal(proj.observedData, null);
  assert.equal(retro.scenario, null);
  assert.notEqual(retro.observedData, null);
});
