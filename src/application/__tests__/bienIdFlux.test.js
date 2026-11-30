import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApplication, createNewEtude, generateBienId } from "../index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import {
  performCreateStudy, performDuplicateStudy, performUpdateBienChamp, performUpdateHypotheses,
  performSetPeriode, performAddFinancement,
} from "../../ui/studyActions.js";

// Sprint 11 — Identité canonique du bien : flux Application / Persistence / UI wiring.

const KEY = "sl_biens_v1";
const build = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  const etudeRepository = createEtudeRepository(storage);
  return { storage, etudeRepository, application: createApplication({ etudeRepository }) };
};
const rawOf = (storage) => JSON.parse(storage.getItem(KEY) || "[]");
const reload = (storage) => { const r = createEtudeRepository(storage); return { repo: r, app: createApplication({ etudeRepository: r }) }; };
const creer = (app, o = {}) => performCreateStudy(app, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022", ...o }).etude;
const legacyEntry = (id, bien = {}, extra = {}) => ({
  id, mode: "analyse", createdAt: "2023-05-01T00:00:00.000Z",
  bien: { nom: "Ancien", adresse: "1 rue A", type_bien: "T2", surface: "40", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2021", prets: [{ id: 7, label: "P1", montant_emprunt: "100000", duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0.3", frais_caution: "500", frais_dossier: "300", champ_pret_inconnu: "keep" }], champ_bien_inconnu: "keep", ...bien },
  annees: { 1: { loyers_hc: "9600", champ_annuel_inconnu: "keep" } },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  champ_entree_inconnu: { a: 1 },
  ...extra,
});

// ─── 4 à 6. Création ────────────────────────────────────────────────────────
test("TEST 4 — une nouvelle étude (chemin réel Application → Repository → storage) possède un Bien.id, persisté dans bien.id", () => {
  const { application, storage } = build();
  const e = creer(application);
  assert.ok(e.investissement.bien.id && typeof e.investissement.bien.id === "string");
  const raw = rawOf(storage);
  assert.equal(raw.length, 1);
  assert.equal(raw[0].bien.id, e.investissement.bien.id);
  assert.equal(raw[0].id, e.id, "l'entrée reste identifiée par Etude.id");
});

test("TEST 5 — Bien.id est distinct de Etude.id (création normale, 300 études)", () => {
  const { application } = build();
  for (let i = 0; i < 300; i++) {
    const e = creer(application, { mode: i % 2 ? "simulation" : "analyse" });
    assert.notEqual(e.investissement.bien.id, e.id);
    assert.ok(!e.investissement.bien.id.includes(e.id), "jamais dérivé de Etude.id pour une nouvelle étude");
  }
});

test("TEST 6 — deux nouvelles études indépendantes ont des Bien.id différents (même milliseconde incluse) ; générateur sans doublon sur 10 000 appels", () => {
  const { application, storage } = build();
  const a = creer(application), b = creer(application);
  assert.notEqual(a.investissement.bien.id, b.investissement.bien.id);
  assert.notEqual(a.id, b.id);
  const ids = rawOf(storage).map((e) => e.bien.id);
  assert.equal(new Set(ids).size, 2);
  const gen = new Set(Array.from({ length: 10000 }, generateBienId));
  assert.equal(gen.size, 10000);
  assert.match(generateBienId(), /^bien-[a-z0-9]+-[a-z0-9]+$/);
});

test("création sur un bien existant : un Bien.id valide fourni est conservé ; un id invalide est remplacé par un nouvel id généré", () => {
  const e = createNewEtude({ id: "E1", mode: "retrospective", investissement: { bien: { id: "bien-existant", nom: "N" } } });
  assert.equal(e.investissement.bien.id, "bien-existant");
  const g = createNewEtude({ id: "E2", mode: "retrospective", investissement: { bien: { id: "  ", nom: "N" } } });
  assert.match(g.investissement.bien.id, /^bien-/);
  const d = createNewEtude({ id: "E3", mode: "projection" });
  assert.match(d.investissement.bien.id, /^bien-/);
});

// ─── 7 et 8. Duplication ────────────────────────────────────────────────────
test("TEST 7 — la duplication CONSERVE Bien.id (mémoire et storage) ; la source n'est pas modifiée", () => {
  const { application, storage } = build();
  const source = creer(application);
  const avant = JSON.stringify(rawOf(storage)[0]);
  const { etude: clone, legacyEntry: entry } = performDuplicateStudy(application, source.id);
  assert.strictEqual(clone.investissement.bien.id, source.investissement.bien.id);
  assert.strictEqual(entry.bien.id, source.investissement.bien.id);
  const raw = rawOf(storage);
  assert.equal(raw.length, 2);
  assert.equal(raw[0].bien.id, raw[1].bien.id);
  assert.equal(JSON.stringify(raw.find((e) => e.id === source.id)), avant, "source strictement inchangée");
});

test("TEST 8 — la duplication possède un NOUVEL Etude.id (≠ source, ≠ Bien.id) ; duplication d'une étude legacy sans bien.id conserve l'id dérivé", () => {
  const { application } = build();
  const source = creer(application);
  const { etude: clone } = performDuplicateStudy(application, source.id);
  assert.notEqual(clone.id, source.id);
  assert.notEqual(clone.id, clone.investissement.bien.id);
  const legacy = build([legacyEntry("L1")]);
  const { etude: c2 } = performDuplicateStudy(legacy.application, "L1");
  assert.equal(c2.investissement.bien.id, "bien-legacy-L1");
  assert.notEqual(c2.id, "L1");
});

// ─── 13. Save → reload ──────────────────────────────────────────────────────
test("TEST 13 — save → reload (nouvelle instance de repository) conserve exactement le même Bien.id, y compris après modifications", () => {
  const { application, storage } = build();
  const e = creer(application);
  performUpdateBienChamp(application, e.id, { nom: "Renommé", adresse: "3 rue B" });
  const { repo, app } = reload(storage);
  assert.strictEqual(repo.get(e.id).investissement.bien.id, e.investissement.bien.id);
  assert.strictEqual(app.getStudy(e.id).investissement.bien.id, e.investissement.bien.id);
  assert.strictEqual(repo.list()[0].investissement.bien.id, e.investissement.bien.id);
});

test("TEST 13 bis — étude legacy SANS bien.id : lecture sans écriture ; au premier enregistrement l'id dérivé est écrit puis reste identique", () => {
  const { application, storage } = build([legacyEntry("L1")]);
  const avant = storage.getItem(KEY);
  for (let i = 0; i < 5; i++) { application.getStudy("L1"); application.listStudies(); }
  assert.equal(storage.getItem(KEY), avant, "get()/list() n'écrivent jamais (aucune régénération à la lecture)");
  assert.equal(application.getStudy("L1").investissement.bien.id, "bien-legacy-L1");
  performUpdateBienChamp(application, "L1", { nom: "Modifié" });
  assert.equal(rawOf(storage)[0].bien.id, "bien-legacy-L1");
  const { repo } = reload(storage);
  assert.equal(repo.get("L1").investissement.bien.id, "bien-legacy-L1");
});

test("TEST 13 ter — un bien.id legacy EXISTANT n'est jamais remplacé (lecture, modification, duplication, réimport)", () => {
  const { application, storage } = build([legacyEntry("L1", { id: "bien-existant-xyz" })]);
  assert.equal(application.getStudy("L1").investissement.bien.id, "bien-existant-xyz");
  performUpdateBienChamp(application, "L1", { nom: "Autre" });
  performUpdateHypotheses(application, "L1", { taux_actualisation: 5 });
  assert.equal(rawOf(storage)[0].bien.id, "bien-existant-xyz");
  const { etude: clone } = performDuplicateStudy(application, "L1");
  assert.equal(clone.investissement.bien.id, "bien-existant-xyz");
  const payload = application.exportPortfolio("3.57");
  const autre = build();
  autre.application.importPortfolio(payload);
  assert.deepEqual(rawOf(autre.storage).map((e) => e.bien.id).sort(), ["bien-existant-xyz", "bien-existant-xyz"]);
});

// ─── 15 (flux). Pas de fusion ───────────────────────────────────────────────
test("TEST 15 bis — deux études legacy distinctes de même nom / adresse / prix / surface restent deux biens distincts après relecture, enregistrement, export / import", () => {
  const meme = { nom: "Identique", adresse: "Même adresse", prix_achat: "100000", surface: "50" };
  const { application, storage } = build([legacyEntry("A", meme), legacyEntry("B", meme)]);
  const ids = () => application.listStudies().map((e) => e.investissement.bien.id);
  assert.deepEqual(ids(), ["bien-legacy-A", "bien-legacy-B"]);
  performUpdateBienChamp(application, "A", { nom: "Identique" });
  performUpdateBienChamp(application, "B", { nom: "Identique" });
  assert.deepEqual(rawOf(storage).map((e) => e.bien.id), ["bien-legacy-A", "bien-legacy-B"]);
  const autre = build();
  autre.application.importPortfolio(application.exportPortfolio("3.57"));
  assert.deepEqual(autre.application.listStudies().map((e) => e.investissement.bien.id), ["bien-legacy-A", "bien-legacy-B"]);
});

// ─── 16. Modifications ──────────────────────────────────────────────────────
test("TEST 16 — aucune modification d'étude ne change Bien.id (bien, hypothèses, périodes, financements, scénario, Application directe)", () => {
  const { application } = build();
  const retro = creer(application), proj = creer(application, { mode: "simulation" });
  const ids = [retro.investissement.bien.id, proj.investissement.bien.id];
  performUpdateBienChamp(application, retro.id, { nom: "N", adresse: "A", type_bien: "T4", surface: "80" });
  performUpdateBienChamp(application, retro.id, { prix_achat: "150000", frais_notaire: "12000" });
  performUpdateHypotheses(application, retro.id, { taux_actualisation: 6, taux_is: 20 });
  performSetPeriode(application, retro.id, 1, { loyers_hc: "9000" });
  performAddFinancement(application, retro.id, { montant_emprunt: "100000", duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0.3", frais_caution: "0", frais_dossier: "0" });
  application.updateStudyScenario(proj.id, { loyerInitial: "700" });
  application.updateStudyInvestissement(proj.id, { bien: { nom: "X" }, acquisition: { prixAchat: "100" } });
  application.updateStudyTrajectoire(proj.id, { anneeAchat: "2020" });
  assert.equal(application.getStudy(retro.id).investissement.bien.id, ids[0]);
  assert.equal(application.getStudy(proj.id).investissement.bien.id, ids[1]);
  assert.notEqual(ids[0], ids[1]);
});

// ─── 17. Repository ─────────────────────────────────────────────────────────
test("TEST 17 — le Repository reste indexé par Etude.id : upsert par Etude.id, deux études d'un même bien coexistent sans écrasement, clé sl_biens_v1 inchangée", () => {
  const { application, storage, etudeRepository } = build();
  const a = creer(application);
  application.updateStudyInvestissement(a.id, { bien: { nom: "v2" } });
  application.updateStudyInvestissement(a.id, { bien: { nom: "v3" } });
  assert.equal(rawOf(storage).length, 1, "même Etude.id → upsert, pas de doublon");
  const { etude: b } = performDuplicateStudy(application, a.id);
  assert.equal(rawOf(storage).length, 2, "même Bien.id, Etude.id différent → deux entrées");
  assert.deepEqual(rawOf(storage).map((e) => e.id).sort(), [a.id, b.id].sort());
  application.updateStudyInvestissement(b.id, { bien: { nom: "autre nom" } });
  assert.equal(application.getStudy(a.id).investissement.bien.nom, "v3", "modifier le snapshot B ne touche pas le snapshot A");
  assert.ok(storage.getItem(KEY) !== null);
  assert.equal(etudeRepository.listRaw().length, 2);
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "persistence", "etudeRepository.js"), "utf8");
  assert.match(src, /findIndex\(\(e\) => e && e\.id === rebuilt\.id\)/, "upsert toujours par Etude.id");
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ""), /bien\.id/, "le repository n'utilise jamais Bien.id comme clé");
});

// ─── 14 et 18. Non-destruction ──────────────────────────────────────────────
test("TEST 14 bis / 18 — étude legacy sans bien.id : après enregistrement, AUCUNE donnée perdue (annees, hypotheses, prêts, metadata, champs inconnus à tous les niveaux)", () => {
  const entry = legacyEntry("L1");
  const { application, storage } = build([entry]);
  performUpdateBienChamp(application, "L1", { nom: "Renommé" });
  const apres = rawOf(storage)[0];
  assert.equal(apres.bien.nom, "Renommé");
  assert.equal(apres.bien.id, "bien-legacy-L1");
  assert.deepEqual(apres.annees, entry.annees, "annees (champ annuel inconnu compris)");
  assert.equal(apres.createdAt, entry.createdAt);
  assert.deepEqual(apres.champ_entree_inconnu, entry.champ_entree_inconnu);
  assert.equal(apres.bien.champ_bien_inconnu, "keep");
  assert.equal(apres.bien.prets[0].champ_pret_inconnu, "keep");
  assert.deepEqual(apres.bien.prets.map((p) => p.id), [7]);
  for (const [k, v] of Object.entries(entry.hypotheses)) assert.equal(apres.hypotheses[k], v);
  for (const [k, v] of Object.entries(entry.bien)) if (!["nom", "prets"].includes(k)) assert.deepEqual(apres.bien[k], v, `bien.${k}`);
});

test("TEST 18 — champs legacy inconnus préservés aussi par l'import (entrées brutes) et par les autres opérations (hypothèses, périodes, financements)", () => {
  const { application, storage } = build([legacyEntry("L1")]);
  performUpdateHypotheses(application, "L1", { taux_actualisation: 6 });
  performSetPeriode(application, "L1", 2, { loyers_hc: "10000" });
  performAddFinancement(application, "L1", { montant_emprunt: "5000", duree_emprunt: "5", taux_emprunt: "2", taux_adi: "0", frais_caution: "0", frais_dossier: "0" });
  const e = rawOf(storage)[0];
  assert.deepEqual(e.champ_entree_inconnu, { a: 1 });
  assert.equal(e.bien.champ_bien_inconnu, "keep");
  assert.equal(e.bien.prets.find((p) => p.id === 7).champ_pret_inconnu, "keep");
  assert.equal(e.annees[1].champ_annuel_inconnu, "keep");
  const imp = build();
  imp.application.importPortfolio({ biens: [legacyEntry("Z", { id: "bien-z" })] });
  assert.deepEqual(rawOf(imp.storage)[0], legacyEntry("Z", { id: "bien-z" }), "l'import ne réécrit pas les entrées brutes");
});

// ─── Architecture ───────────────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("architecture — génération de Bien.id dans Application (pas dans React / Domain), sans stockage ; moteurs, comparateur et recalcul inchangés dans leur logique", () => {
  const ce = code("application/createEtude.js");
  assert.match(ce, /generateBienId/);
  assert.doesNotMatch(ce, /localStorage|sessionStorage|react|supabase/i);
  assert.doesNotMatch(code("Return-v3_57.jsx"), /generateBienId|bien-legacy-/);
  for (const f of ["engine/computeSimulation.js", "engine/computeAllYears.js", "application/comparerEtudes.js", "application/recalculateEtude.js", "domain/adapters/engineInputs.js"]) {
    assert.doesNotMatch(code(f), /bien\.id|bien-legacy|generateBienId/, f);
  }
});

test("un Bien.id n'influence aucun calcul : recalcul identique avec ou sans id canonique", () => {
  const { application } = build();
  const e = creer(application);
  application.updateStudyInvestissement(e.id, { acquisition: { prixAchat: "160000", fraisNotaire: "12800" } });
  const a = application.recalculateStudy(e.id).results;
  const sans = { ...application.getStudy(e.id) };
  sans.investissement = { ...sans.investissement, bien: { ...sans.investissement.bien, id: "autre-id-totalement-different" } };
  assert.deepEqual(application.recalculateStudy(sans).results, a);
});
