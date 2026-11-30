import { test } from "node:test";
import assert from "node:assert/strict";
import { createApplication } from "../createApplication.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { createProfilRepository } from "../../persistence/profilRepository.js";
import { createSelectionRepository } from "../../persistence/selectionRepository.js";
import { MODES } from "../../domain/index.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(
    seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined
  );
  return createApplication({
    etudeRepository: createEtudeRepository(storage),
    profilRepository: createProfilRepository(storage),
    selectionRepository: createSelectionRepository(storage),
  });
}

test("createApplication — sans etudeRepository injecté, les opérations Étude échouent explicitement (pas de dépendance dure à localStorage)", () => {
  const app = createApplication({});
  assert.throws(() => app.listStudies(), /etudeRepository requis mais non injecté/);
});

test("createStudy — crée et persiste, retrouvable via listStudies/getStudy", () => {
  const app = buildApp();
  const etude = app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  assert.equal(app.listStudies().length, 1);
  assert.equal(app.getStudy("e1").id, "e1");
  assert.equal(etude.mode, MODES.RETROSPECTIVE);
});

test("updateStudyInvestissement — modifie et persiste la mise à jour", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.PROJECTION });
  app.updateStudyInvestissement("e1", { bien: { nom: "Appartement Blagnac" } });
  assert.equal(app.getStudy("e1").investissement.bien.nom, "Appartement Blagnac");
});

test("updateStudyInvestissement — Étude introuvable lève une erreur explicite", () => {
  const app = buildApp();
  assert.throws(() => app.updateStudyInvestissement("inexistant", {}), /introuvable/);
});

test("updateStudyScenario — refuse sur une Étude rétrospective (garde-fou de transition propagé jusqu'à l'Application injectée)", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  assert.throws(() => app.updateStudyScenario("e1", { duree: 10 }), /réservée aux Études en mode projection/);
});

test("setStudyPeriodeObservee — ajoute une période et persiste", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.setStudyPeriodeObservee("e1", { annee: 1, donnees: { loyers_hc: "9600" } });
  const etude = app.getStudy("e1");
  assert.equal(etude.observedData.periodes.length, 1);
});

// ── R-002.H — removeStudyPeriodeObservee ────────────────────────────────────
test("removeStudyPeriodeObservee — retire une période et persiste", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.setStudyPeriodeObservee("e1", { annee: 1, donnees: { loyers_hc: "9600" } });
  app.setStudyPeriodeObservee("e1", { annee: 2, donnees: { loyers_hc: "9800" } });
  app.removeStudyPeriodeObservee("e1", 1);
  const etude = app.getStudy("e1");
  assert.equal(etude.observedData.periodes.length, 1);
  assert.equal(etude.observedData.periodes[0].annee, 2);
});

test("removeStudyPeriodeObservee — Étude introuvable lève une erreur explicite", () => {
  const app = buildApp();
  assert.throws(() => app.removeStudyPeriodeObservee("inexistant", 1), /introuvable/);
});

test("removeStudyPeriodeObservee — isolation entre études : ne touche pas une autre Étude", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.createStudy({ id: "e2", mode: MODES.RETROSPECTIVE });
  app.setStudyPeriodeObservee("e1", { annee: 1, donnees: { loyers_hc: "9600" } });
  app.setStudyPeriodeObservee("e2", { annee: 1, donnees: { loyers_hc: "5000" } });
  app.removeStudyPeriodeObservee("e1", 1);
  assert.equal(app.getStudy("e1").observedData.periodes.length, 0);
  assert.equal(app.getStudy("e2").observedData.periodes.length, 1);
});

test("removeStudyPeriodeObservee — refuse sur une Étude projection", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.PROJECTION });
  assert.throws(() => app.removeStudyPeriodeObservee("e1", 1), /réservée aux Études en mode rétrospective/);
});

test("removeStudy — supprime l'Étude ciblée uniquement", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.createStudy({ id: "e2", mode: MODES.PROJECTION });
  app.removeStudy("e1");
  assert.equal(app.getStudy("e1"), null);
  assert.ok(app.getStudy("e2"));
});

test("recalculateStudy — accepte un id (relu via repository) et retourne results+anomalies sans les persister", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.setStudyPeriodeObservee("e1", { annee: 1, donnees: { loyers_hc: "9600", interets_emprunt: "0" } });
  const computed = app.recalculateStudy("e1");
  assert.ok(Array.isArray(computed.results));
  assert.ok(Array.isArray(computed.anomalies));
  // Le résultat calculé n'est pas écrit dans le repository :
  const reloaded = app.getStudy("e1");
  assert.equal("results" in reloaded, false);
});

test("prepareStudyForUI — assemble une forme legacy prête pour l'UI existante", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  const ui = app.prepareStudyForUI("e1");
  assert.equal(ui.mode, "analyse");
  assert.ok("bien" in ui);
  assert.ok("annees" in ui);
  assert.ok("results" in ui);
  assert.ok("anomalies" in ui);
});

test("getProfil/saveProfil — round trip via l'Application", () => {
  const app = buildApp();
  app.saveProfil({ prenom: "Cédric", nom: "Davezat" });
  assert.equal(app.getProfil().prenom, "Cédric");
});

test("getActiveStudyId/setActiveStudyId — round trip via l'Application", () => {
  const app = buildApp();
  app.setActiveStudyId("e1");
  assert.equal(app.getActiveStudyId(), "e1");
});

test("resetAll — vide études/profil/sélection", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  app.saveProfil({ prenom: "Cédric" });
  app.setActiveStudyId("e1");
  app.resetAll();
  assert.deepEqual(app.listStudies(), []);
  assert.equal(app.getProfil().prenom, "");
  assert.equal(app.getActiveStudyId(), null);
});

test("exportPortfolio / importPortfolio — round trip complet via l'Application", () => {
  const appA = buildApp();
  appA.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  appA.updateStudyInvestissement("e1", { bien: { nom: "Bien à exporter" } });
  appA.saveProfil({ prenom: "Cédric" });
  const payload = appA.exportPortfolio("3.57");

  const appB = buildApp(); // instance "vierge" distincte
  const result = appB.importPortfolio(payload);
  assert.equal(result.ok, true);
  assert.equal(appB.getStudy("e1").investissement.bien.nom, "Bien à exporter");
  assert.equal(appB.getProfil().prenom, "Cédric");
});

test("R-002.M-CORRECTIF — listStudiesRaw() reflète exactement ce qui vient d'être persisté par importPortfolio (pas de divergence après import)", () => {
  const app = buildApp();
  app.createStudy({ id: "existant", mode: MODES.RETROSPECTIVE });
  const payloadImporte = { biens: [{ id: "importe", mode: "analyse", bien: { nom: "Importé", type_bien: "T1", annee_achat: "2026", annee_exploitation: "2026", prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 }, annees: {}, hypotheses: {}, createdAt: "2026-01-01T00:00:00.000Z" }] };
  app.importPortfolio(payloadImporte);
  const raw = app.listStudiesRaw();
  assert.equal(raw.length, 2);
  assert.ok(raw.some((e) => e.id === "existant"));
  assert.ok(raw.some((e) => e.id === "importe"));
});

test("importPortfolio — fusion par id : préserve les études existantes non concernées par l'import", () => {
  const app = buildApp();
  app.createStudy({ id: "existant", mode: MODES.RETROSPECTIVE });
  const payloadImporte = { biens: [{ id: "nouveau", mode: "analyse", bien: { nom: "Importé", type_bien: "T1", annee_achat: "2026", annee_exploitation: "2026", prix_achat: "100000", frais_notaire: "8000", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 }, annees: {}, hypotheses: {}, createdAt: "2026-01-01T00:00:00.000Z" }] };
  app.importPortfolio(payloadImporte);
  assert.ok(app.getStudy("existant"));
  assert.ok(app.getStudy("nouveau"));
});

test("importPortfolio — format invalide retourne { ok:false } sans modifier la collection existante", () => {
  const app = buildApp();
  app.createStudy({ id: "e1", mode: MODES.RETROSPECTIVE });
  const result = app.importPortfolio({ pasDeBiens: true });
  assert.equal(result.ok, false);
  assert.equal(app.listStudies().length, 1);
});

test("exportStudy — Étude introuvable lève une erreur explicite", () => {
  const app = buildApp();
  assert.throws(() => app.exportStudy("inexistant", "3.57"), /introuvable/);
});
