import { test } from "node:test";
import assert from "node:assert/strict";
import { translateHypothesesPatch, performUpdateHypotheses, performCreateStudy } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined);
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

// ── A. Mapping ──────────────────────────────────────────────────────────────
test("A. translateHypothesesPatch — mappe les 4 champs legacy snake_case vers Fiscalite.parametres camelCase", () => {
  const domainPatch = translateHypothesesPatch({
    taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3,
  });
  assert.deepEqual(domainPatch, { tauxActualisation: 5, tauxIS: 20, seuilIS: 50000, tauxRevalorisation: 3 });
});

test("A. translateHypothesesPatch — ignore une clé legacy inconnue plutôt que de l'absorber silencieusement", () => {
  const domainPatch = translateHypothesesPatch({ taux_is: 20, champ_futur_inconnu: "x" });
  assert.deepEqual(domainPatch, { tauxIS: 20 });
  assert.equal("champ_futur_inconnu" in domainPatch, false);
});

test("A. translateHypothesesPatch — objet vide/undefined ne lève pas", () => {
  assert.deepEqual(translateHypothesesPatch({}), {});
  assert.deepEqual(translateHypothesesPatch(undefined), {});
});

// ── B. Persistance (Application -> Repository -> storage) ─────────────────
test("B. performUpdateHypotheses — le chemin réel atteint le storage brut (indépendamment de l'Application/Repository)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse" });

  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  const entry = raw.find((e) => e.id === etude.id);
  assert.deepEqual(entry.hypotheses, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });
});

test("B. performUpdateHypotheses — passe réellement par Application.updateStudyHypotheses (espionnage d'appel, une seule persistance malgré 2 concepts Domain)", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const calls = [];
  const original = application.updateStudyHypotheses.bind(application);
  application.updateStudyHypotheses = (id, patch) => { calls.push({ id, patch }); return original(id, patch); };

  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, etude.id);
  assert.deepEqual(calls[0].patch, { tauxActualisation: 5, tauxIS: 20, seuilIS: 50000, tauxRevalorisation: 3 });
});

test("B. performUpdateHypotheses — legacyEntry retourné est identique à ce qui a été écrit (une seule vérité)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const { legacyEntry } = performUpdateHypotheses(application, etude.id, { taux_actualisation: 6, taux_is: 25, taux_is_seuil: 42500, taux_revalorisation: 2 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(legacyEntry, raw.find((e) => e.id === etude.id));
});

// ── C. Réouverture (sauvegarde puis relecture) ─────────────────────────────
test("C. sauvegarde puis relecture via une nouvelle instance de repository (simulation de rechargement) — valeur conservée", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });

  const repoApresReload = createEtudeRepository(storage);
  const relu = repoApresReload.get(etude.id);
  assert.deepEqual(relu.parametresAnalyse, { tauxActualisation: 5, tauxRevalorisation: 3 });
  assert.deepEqual(relu.investissement.fiscalite.parametres, { tauxIS: 20, seuilIS: 50000 });
});

// ── D. Compatibilité : champs non concernés / inconnus conservés ──────────
test("D. modifier les hypothèses ne touche pas bien/annees/prets (champs non concernés conservés)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2022" });
  const before = JSON.parse(storage.getItem("sl_biens_v1"))[0];

  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });

  const after = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.deepEqual(after.bien, before.bien);
  assert.deepEqual(after.annees, before.annees);
  assert.equal(after.id, before.id);
  assert.equal(after.createdAt, before.createdAt);
});

test("D. un champ inconnu déjà présent sur l'entrée legacy survit à une mise à jour des hypothèses (garanti par le Repository, R-002.D)", () => {
  const seed = [{
    id: "abc123", mode: "analyse", indicateur_perso: "valeur maison",
    bien: { nom: "X", adresse: "", surface: "", type_bien: "T1", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 },
    annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    createdAt: "2026-01-01T00:00:00.000Z",
  }];
  const { application, storage } = buildApp(seed);
  performUpdateHypotheses(application, "abc123", { taux_actualisation: 5, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].indicateur_perso, "valeur maison");
});

// ── E. Valeurs : 0, absence, chaîne vide ───────────────────────────────────
test("E. une valeur 0 explicite reste 0 (pas transformée en vide/absente)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateHypotheses(application, etude.id, { taux_actualisation: 0, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].hypotheses.taux_actualisation, 0);
});

test("E. une chaîne vide reste '' et n'est jamais coercée à 0 (missing != zero)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateHypotheses(application, etude.id, { taux_actualisation: "", taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].hypotheses.taux_actualisation, "");
  assert.notEqual(raw[0].hypotheses.taux_actualisation, 0);
});

// ── F. Modes : aucun changement implicite ──────────────────────────────────
test("F. mettre à jour les hypothèses d'une étude rétrospective la laisse rétrospective", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].mode, "analyse");
});

test("F. mettre à jour les hypothèses d'une étude projection la laisse projection", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].mode, "simulation");
  assert.ok(raw[0].simHypotheses); // toujours présent (voir note R-002.A/D)
});

// ── G. Non-régression création/suppression (R-002.E) ──────────────────────
test("G. non-régression : création (R-002.E) fonctionne toujours après le câblage R-002.F", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 1);
  assert.equal(raw[0].id, etude.id);
});

test("G. non-régression : suppression (R-002.E) fonctionne toujours après le câblage R-002.F", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "À supprimer" });
  application.removeStudy(etude.id);
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 0);
});

// ── Double write (sprint §12) ───────────────────────────────────────────────
test("§12 — performUpdateHypotheses écrit sl_biens_v1 EXACTEMENT une fois (pas de double write)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });

  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === "sl_biens_v1") writeCount += 1;
    return originalSetItem(key, value);
  };

  performUpdateHypotheses(application, etude.id, { taux_actualisation: 5, taux_is: 20, taux_is_seuil: 50000, taux_revalorisation: 3 });

  assert.equal(writeCount, 1, "Application/Repository doit écrire sl_biens_v1 une seule fois pour cette modification");
});
