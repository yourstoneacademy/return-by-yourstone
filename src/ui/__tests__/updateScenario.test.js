import { test } from "node:test";
import assert from "node:assert/strict";
import { translateScenarioPatch, performUpdateScenario, performCreateStudy } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { composantsAmortDefaut } from "../../domain/amortComposants.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined);
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

const fullSimHyp = {
  duree_projection: 15, loyer_initial: "650", revalorisation_loyer: 1.2,
  taux_vacance: 4, charges_pct_loyers: 28, travaux_annuels: "300",
  dotation_amort: "", interets_annee1: "4200", capital_annee1: "3600",
  taux_is: 15, taux_is_seuil: 42500,
};

// ── A. Mapping ──────────────────────────────────────────────────────────────
test("A. translateScenarioPatch — mappe les 11 champs à plat (Model Freeze v1.0 — plus de sous-objets imbriqués)", () => {
  const domainPatch = translateScenarioPatch(fullSimHyp);
  assert.deepEqual(domainPatch, {
    dureeProjection: 15, loyerInitial: "650", revalorisationLoyer: 1.2, tauxVacance: 4,
    chargesPctLoyers: 28, travauxAnnuels: "300", dotationAmort: "",
    interetsAnnee1: "4200", capitalAnnee1: "3600",
    tauxIS: 15, seuilIS: 42500,
  });
});

test("A. translateScenarioPatch — ignore une clé legacy inconnue plutôt que de l'absorber silencieusement", () => {
  const domainPatch = translateScenarioPatch({ duree_projection: 10, champ_futur_inconnu: "x" });
  assert.deepEqual(domainPatch, { dureeProjection: 10 });
  assert.equal("champ_futur_inconnu" in domainPatch, false);
});

test("A. translateScenarioPatch — objet vide/undefined ne lève pas", () => {
  assert.deepEqual(translateScenarioPatch({}), {});
  assert.deepEqual(translateScenarioPatch(undefined), {});
});

test("A. translateScenarioPatch — un seul champ renseigné ne crée que cette clé (à plat, pas de sous-objet)", () => {
  const domainPatch = translateScenarioPatch({ taux_is: 20 });
  assert.deepEqual(domainPatch, { tauxIS: 20 });
});

// ── B. Application ───────────────────────────────────────────────────────
test("B. performUpdateScenario — passe réellement par Application.updateStudyScenario (espionnage d'appel)", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  const calls = [];
  const original = application.updateStudyScenario.bind(application);
  application.updateStudyScenario = (id, patch) => { calls.push({ id, patch }); return original(id, patch); };

  performUpdateScenario(application, etude.id, fullSimHyp);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, etude.id);
  assert.equal(calls[0].patch.dureeProjection, 15);
});

test("B. performUpdateScenario — la bonne Étude est chargée et sauvegardée", () => {
  const { application, storage } = buildApp();
  const { etude: e1 } = performCreateStudy(application, { nom: "Étude A", mode: "simulation" });
  const { etude: e2 } = performCreateStudy(application, { nom: "Étude B", mode: "simulation" });

  performUpdateScenario(application, e1.id, fullSimHyp);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.find((e) => e.id === e1.id).simHypotheses.duree_projection, 15);
  assert.equal(raw.find((e) => e.id === e2.id).simHypotheses.duree_projection, 20); // valeur par défaut, non touchée
});

// ── C. Persistence réelle ───────────────────────────────────────────────────
test("C. performUpdateScenario — le chemin réel atteint le storage brut", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });

  performUpdateScenario(application, etude.id, fullSimHyp);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  const entry = raw.find((e) => e.id === etude.id);
  // Sprint 14 : une NOUVELLE projection est détaillée : ses cinq montants initiaux sont stockés (non renseignés = "")
  // en plus de la saisie legacy ; aucune autre clé n'est ajoutée.
  assert.deepEqual(entry.simHypotheses, { ...fullSimHyp, charges_mensuelles: "" /* Sprint 24B */, revalorisation_charges: "0" /* Sprint 25 : une NOUVELLE projection démarre à 0 % */, charges_copro_initiales: "", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "", /* Sprint 36 (ADAPTATION JUSTIFIÉE) : nouvelles clés d'amortissement par composants */ base_amortissable: "", amort_composants: composantsAmortDefaut() });
});

test("C. performUpdateScenario écrit sl_biens_v1 EXACTEMENT une fois (pas de double write)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });

  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };

  performUpdateScenario(application, etude.id, fullSimHyp);

  assert.equal(writeCount, 1);
});

// ── D. Réouverture ──────────────────────────────────────────────────────────
test("D. sauvegarde puis relecture via une nouvelle instance de repository — valeurs conservées", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performUpdateScenario(application, etude.id, fullSimHyp);

  const repoApresReload = createEtudeRepository(storage);
  const relu = repoApresReload.get(etude.id);
  assert.equal(relu.scenario.dureeProjection, 15);
  assert.equal(relu.scenario.loyerInitial, "650");
  assert.equal(relu.scenario.interetsAnnee1, "4200");
  assert.equal(relu.scenario.capitalAnnee1, "3600");
});

// ── E. Compatibilité ─────────────────────────────────────────────────────────
test("E. modifier le scénario ne touche pas bien/hypotheses/annees (champs non concernés conservés)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T2 Blagnac", type_bien: "T2", mode: "simulation", annee_achat: "2026", annee_exploitation: "2026" });
  const before = JSON.parse(storage.getItem("sl_biens_v1"))[0];

  performUpdateScenario(application, etude.id, fullSimHyp);

  const after = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.deepEqual(after.bien, before.bien);
  assert.deepEqual(after.hypotheses, before.hypotheses);
  assert.deepEqual(after.annees, before.annees);
  assert.equal(after.id, before.id);
});

test("E. un champ inconnu déjà présent sur l'entrée legacy survit à une mise à jour du scénario (garanti par le Repository, R-002.D)", () => {
  const seed = [{
    id: "abc123", mode: "simulation", indicateur_perso: "valeur maison",
    bien: { nom: "X", adresse: "", surface: "", type_bien: "T1", annee_achat: "2026", annee_exploitation: "2026", prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 },
    annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    simHypotheses: { duree_projection: 20, loyer_initial: "", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" },
    createdAt: "2026-01-01T00:00:00.000Z",
  }];
  const { application, storage } = buildApp(seed);
  performUpdateScenario(application, "abc123", fullSimHyp);
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].indicateur_perso, "valeur maison");
});

// ── F. Valeurs ───────────────────────────────────────────────────────────────
test("F. une valeur 0 explicite reste 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performUpdateScenario(application, etude.id, { ...fullSimHyp, taux_vacance: 0 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].simHypotheses.taux_vacance, 0);
});

test("F. une chaîne vide reste '' et n'est jamais coercée à 0 (missing != zero)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performUpdateScenario(application, etude.id, { ...fullSimHyp, dotation_amort: "" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].simHypotheses.dotation_amort, "");
  assert.notEqual(raw[0].simHypotheses.dotation_amort, 0);
});

// ── G. Mode ──────────────────────────────────────────────────────────────────
test("G. modification autorisée sur une Étude Projection", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  const { etude: updated } = performUpdateScenario(application, etude.id, fullSimHyp);
  assert.equal(updated.mode, "projection");
});

test("G. modification refusée sur une Étude Rétrospective par le garde-fou existant", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  assert.throws(
    () => performUpdateScenario(application, etude.id, fullSimHyp),
    /réservée aux Études en mode projection/
  );
});

test("G. le mode ne change jamais suite à une tentative refusée", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  try { performUpdateScenario(application, etude.id, fullSimHyp); } catch { /* attendu */ }
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].mode, "analyse");
});

// ── H. Non-régression ────────────────────────────────────────────────────────
test("H. non-régression : création (R-002.E) fonctionne toujours", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 1);
  assert.equal(raw[0].id, etude.id);
});

test("H. non-régression : suppression (R-002.E) fonctionne toujours", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "À supprimer" });
  application.removeStudy(etude.id);
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1")).length, 0);
});
