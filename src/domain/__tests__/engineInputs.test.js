import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { bienForEngine, hypothesesForEngine, simHypothesesForEngine, engineInputsFromEtude } from "../adapters/engineInputs.js";
import { etudeFromLegacyBienEntry, legacyBienEntryFromEtude } from "../adapters/legacyReturnAdapter.js";
import { composantsAmortDefaut } from "../amortComposants.js";

// R-002.N5 — Préparation ciblée des entrées moteur depuis l'Étude Domain.

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };

const prets = [
  { id: 11, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" },
  { id: 12, label: "Prêt travaux", montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4", taux_adi: "0", frais_caution: "0", frais_dossier: "100" },
];
const bienLegacy = {
  nom: "T3", adresse: "12 rue X", surface: "62", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2023",
  prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000", valeur_venale_acquisition: "190000",
  valeur_mobilier: "3000", frais_agence: "5000", prets, duree_amortissement: 30,
};
const hypLegacy = { taux_actualisation: 5, taux_is: 17, taux_is_seuil: 40000, taux_revalorisation: 3 };
const retro = { id: "r1", mode: "analyse", bien: bienLegacy, annees: { 1: { loyers_hc: "9600", is: "" }, 4: { loyers_hc: 0, is: undefined } }, hypotheses: hypLegacy };
const simLegacy = { duree_projection: 12, loyer_initial: "650", charges_mensuelles: "", /* Sprint 24B : nouvelle clé (indicateur loyer CC) */ revalorisation_charges: "", /* Sprint 25 : nouvelle clé (\"\" = études antérieures) */ revalorisation_loyer: 1.2, taux_vacance: 4, charges_pct_loyers: 28, travaux_annuels: "300", dotation_amort: "100", base_amortissable: "", amort_composants: composantsAmortDefaut(), /* Sprint 36 */ interets_annee1: "2000", capital_annee1: "3000", taux_is: "19", taux_is_seuil: "38000" };
const proj = { id: "p1", mode: "simulation", bien: bienLegacy, annees: {}, hypotheses: hypLegacy, simHypotheses: simLegacy };

test("bienForEngine — mapping exact Domain → forme moteur (y compris plusieurs prêts, fiscalité, trajectoire)", () => {
  const etude = etudeFromLegacyBienEntry(retro);
  assert.deepEqual(bienForEngine(etude), bienLegacy);
});

test("hypothesesForEngine — taux d'analyse (parametresAnalyse) + fiscalité", () => {
  assert.deepEqual(hypothesesForEngine(etudeFromLegacyBienEntry(retro)), hypLegacy);
});

test("simHypothesesForEngine — scénario Projection → 11 champs moteur ; null hors Projection", () => {
  assert.deepEqual(simHypothesesForEngine(etudeFromLegacyBienEntry(proj)), simLegacy);
  assert.equal(simHypothesesForEngine(etudeFromLegacyBienEntry(retro)), null);
});

test("engineInputsFromEtude — rétrospectif : periodes = observedData.periodes (même référence, valeurs \"\", 0, undefined conservées)", () => {
  const etude = etudeFromLegacyBienEntry(retro);
  const inp = engineInputsFromEtude(etude);
  assert.equal(inp.periodes, etude.observedData.periodes);
  assert.deepEqual(inp.periodes.map((p) => p.annee), [1, 4]);
  assert.strictEqual(inp.periodes[0].donnees.is, "");
  assert.strictEqual(inp.periodes[1].donnees.loyers_hc, 0);
  assert.ok("is" in inp.periodes[1].donnees && inp.periodes[1].donnees.is === undefined);
  assert.deepEqual(inp.simHypotheses, {});
  assert.deepEqual(Object.keys(inp).sort(), ["bien", "hypotheses", "periodes", "simHypotheses"]);
});

test("engineInputsFromEtude — projection : scénario mappé, periodes = [] (comportement historique)", () => {
  const inp = engineInputsFromEtude(etudeFromLegacyBienEntry(proj));
  assert.deepEqual(inp.simHypotheses, simLegacy);
  assert.deepEqual(inp.periodes, []);
});

test("engineInputsFromEtude — données manquantes / valeurs vides : conservées telles quelles, aucune valeur inventée", () => {
  const vide = etudeFromLegacyBienEntry({ id: "v", mode: "analyse", bien: { prets: [] }, annees: {}, hypotheses: {} });
  const inp = engineInputsFromEtude(vide);
  assert.equal(inp.bien.prix_achat, "");
  assert.equal(inp.bien.nom, "");
  assert.deepEqual(inp.bien.prets, []);
  assert.deepEqual(inp.periodes, []);
  // Projection sans scénario explicite : défauts de Scenario (jamais undefined)
  const p = etudeFromLegacyBienEntry({ id: "v2", mode: "simulation", bien: { prets: [] }, annees: {}, hypotheses: {} });
  assert.equal(engineInputsFromEtude(p).simHypotheses.duree_projection, 20);
});

test("engineInputsFromEtude — aucune mutation (Étude profondément gelée) et objets produits neufs", () => {
  for (const entry of [retro, proj]) {
    const etude = gele(etudeFromLegacyBienEntry(entry));
    const a = engineInputsFromEtude(etude);
    const b = engineInputsFromEtude(etude);
    assert.notEqual(a.bien, b.bien);
    assert.notEqual(a.bien.prets, b.bien.prets);
    assert.notEqual(a.hypotheses, b.hypotheses);
    assert.deepEqual(a, b);
  }
});

test("engineInputsFromEtude — ne reconstruit PAS une entrée legacy complète (ni id, ni mode, ni annees, ni createdAt)", () => {
  const inp = engineInputsFromEtude(etudeFromLegacyBienEntry(retro));
  for (const k of ["id", "mode", "annees", "createdAt"]) assert.ok(!(k in inp), k);
});

test("source unique du mapping — legacyBienEntryFromEtude produit exactement les mêmes bien / hypotheses / simHypotheses", () => {
  for (const entry of [retro, proj]) {
    const etude = etudeFromLegacyBienEntry(entry);
    const legacy = legacyBienEntryFromEtude(etude);
    const inp = engineInputsFromEtude(etude);
    // Sprint 11 : legacy.bien porte en plus l'identité canonique (bien.id) ; l'entrée moteur ne la porte pas.
    const { id: bienId, ...bienSansId } = legacy.bien;
    assert.equal(bienId, etude.investissement.bien.id);
    assert.deepEqual(bienSansId, inp.bien);
    assert.ok(!("id" in inp.bien), "l'identité n'est pas une entrée de calcul");
    assert.deepEqual(legacy.hypotheses, inp.hypotheses);
    if (entry.mode === "simulation") assert.deepEqual(legacy.simHypotheses, inp.simHypotheses);
    else assert.ok(!("simHypotheses" in legacy));
  }
});

// ── Verrou : tous les champs réellement lus par le moteur sont produits par la préparation.
const __dirname = dirname(fileURLToPath(import.meta.url));
const lireMoteur = (f) => readFileSync(join(__dirname, "..", "..", "engine", f), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const champs = (src, re) => new Set([...src.matchAll(re)].map((m) => m[1]));

test("verrou moteur — champs de bien / prêts / hypothèses / simHyp lus par le moteur ⊆ champs préparés", () => {
  const etudeR = etudeFromLegacyBienEntry(retro);
  const inpR = engineInputsFromEtude(etudeR);
  const inpP = engineInputsFromEtude(etudeFromLegacyBienEntry(proj));
  const bienKeys = new Set(Object.keys(inpR.bien));
  const pretKeys = new Set(Object.keys(inpR.bien.prets[0]));
  const hypKeys = new Set(Object.keys(inpR.hypotheses));
  const simKeys = new Set(Object.keys(inpP.simHypotheses));
  let lus = 0;
  for (const f of ["computeAllYears.js", "computeSimulation.js", "detectAnomalies.js"]) {
    const src = lireMoteur(f);
    const b = champs(src, /\bbien\.([a-z_0-9]+)/g);
    const p = new Set([...champs(src, /\bp\.([a-z_0-9]+)/g), ...champs(src, /\?\.\[0\]\?\.([a-z_0-9]+)/g)]);
    const h = champs(src, /\bhypotheses\.([a-z_0-9]+)/g);
    const s = champs(src, /\bsimHyp\.([a-z_0-9]+)/g);
    for (const k of b) { assert.ok(bienKeys.has(k), `${f} lit bien.${k} non préparé`); lus++; }
    for (const k of p) { assert.ok(pretKeys.has(k), `${f} lit prêt.${k} non préparé`); lus++; }
    for (const k of h) { assert.ok(hypKeys.has(k), `${f} lit hypotheses.${k} non préparé`); lus++; }
    for (const k of s) { assert.ok(simKeys.has(k), `${f} lit simHyp.${k} non préparé`); lus++; }
  }
  assert.ok(lus >= 40, "le verrou doit réellement lire des champs");
});
