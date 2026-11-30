import { test } from "node:test";
import assert from "node:assert/strict";
import { createScenario, createEtude, MODES } from "../index.js";
import { etudeFromLegacyBienEntry, legacyBienEntryFromEtude } from "../adapters/legacyReturnAdapter.js";
import { engineInputsFromEtude, simHypothesesForEngine } from "../adapters/engineInputs.js";

// Sprint 14 — Scenario : cinq montants initiaux ; compatibilité legacy (anciennes projections).

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const CHAMPS = ["chargesCoproInitiales", "assurancePnoInitiale", "honorairesGeranceInitiales", "gliInitiales", "taxeFonciereInitiale"];
const CLES_LEGACY = ["charges_copro_initiales", "assurance_pno_initiale", "honoraires_gerance_initiales", "gli_initiales", "taxe_fonciere_initiale"];
const legacyProj = (o = {}, sim = {}) => ({
  id: "P1", mode: "simulation", createdAt: "2024-01-01T00:00:00.000Z",
  bien: { nom: "T3", prix_achat: "160000", annee_achat: "2024", annee_exploitation: "2025", prets: [], champ_bien_inconnu: "keep" },
  annees: {}, hypotheses: { taux_actualisation: 4 },
  simHypotheses: { duree_projection: 12, loyer_initial: "650", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "", ...sim },
  champ_entree_inconnu: { a: 1 }, ...o,
});

// ─── A. Scenario ────────────────────────────────────────────────────────────
test("TEST 1 — les cinq montants existent dans le Scenario (plat, noms canoniques), valeur par défaut d'un nouveau scénario = \"\" (non renseigné)", () => {
  const s = createScenario();
  for (const c of CHAMPS) assert.strictEqual(s[c], "", c);
  for (const c of CHAMPS) assert.ok(!(typeof s[c] === "object"), `${c} reste plat`);
  assert.deepEqual(Object.keys(s).filter((k) => CHAMPS.includes(k)).sort(), [...CHAMPS].sort());
  const e = createEtude({ id: "E", mode: MODES.PROJECTION });
  for (const c of CHAMPS) assert.strictEqual(e.scenario[c], "", `un nouvel Étude projection porte ${c}`);
  assert.strictEqual(createEtude({ id: "R", mode: MODES.RETROSPECTIVE }).scenario, null);
});

test("TESTS 2, 3, 4 — valeurs saisies conservées EXACTEMENT ; \"\" n'est pas transformé en 0 dans le domaine ; 0 reste 0 ; chaînes, nombres, négatifs, formats français inchangés", () => {
  const entrees = ["1250", 1250, "1 234,50", "-40", 0, "0", "", "   ", "abc"];
  for (const v of entrees) {
    const s = createScenario({ chargesCoproInitiales: v, assurancePnoInitiale: v, honorairesGeranceInitiales: v, gliInitiales: v, taxeFonciereInitiale: v });
    for (const c of CHAMPS) assert.ok(Object.is(s[c], v), `${c} = ${JSON.stringify(v)}`);
  }
  const s = createScenario({ gliInitiales: "" });
  assert.strictEqual(s.gliInitiales, "");
  assert.notStrictEqual(s.gliInitiales, 0);
  assert.strictEqual(createScenario({ gliInitiales: 0 }).gliInitiales, 0);
  assert.strictEqual(createScenario({ gliInitiales: null }).gliInitiales, null, "null = ancien scénario, préservé");
  // chargesPctLoyers conservé (compatibilité) et indépendant
  assert.strictEqual(createScenario({ chargesPctLoyers: 25 }).chargesPctLoyers, 25);
  assert.strictEqual(createScenario().chargesPctLoyers, 30);
});

// ─── F. Legacy ──────────────────────────────────────────────────────────────
test("TESTS 24, 25 — une ancienne projection (chargesPctLoyers, sans les cinq clés) se charge ; AUCUN montant détaillé n'est inventé : les cinq valent null (scénario legacy)", () => {
  const e = etudeFromLegacyBienEntry(legacyProj());
  assert.equal(e.mode, "projection");
  assert.equal(e.scenario.chargesPctLoyers, 30);
  for (const c of CHAMPS) assert.strictEqual(e.scenario[c], null, c);
  for (const c of CHAMPS) assert.ok(e.scenario[c] !== "" && e.scenario[c] !== 0, `${c} non inventé`);
  // le chargement n'a rien modifié de l'entrée
  const entry = gele(legacyProj());
  assert.doesNotThrow(() => etudeFromLegacyBienEntry(entry));
});

test("TEST 26 — les données legacy existantes ne sont pas perdues : aller-retour sans ajout ni perte (aucune des cinq clés n'est écrite pour un ancien scénario), copie brute intacte", () => {
  const entry = legacyProj();
  const e = etudeFromLegacyBienEntry(entry);
  const back = legacyBienEntryFromEtude(e);
  for (const k of CLES_LEGACY) assert.ok(!(k in back.simHypotheses), `${k} ne doit pas apparaître pour un ancien scénario`);
  for (const [k, v] of Object.entries(entry.simHypotheses)) assert.deepEqual(back.simHypotheses[k], v, `simHypotheses.${k}`);
  // les champs inconnus vivent dans la copie brute (metadata._legacy) que le repository refusionne à l'écriture
  assert.equal(e.metadata._legacy.bien.champ_bien_inconnu, "keep");
  assert.deepEqual(e.metadata._legacy, entry, "copie brute intacte (aucune clé détaillée injectée)");
  assert.equal(back.id, entry.id);
});

test("legacy → Domain → legacy pour un scénario DÉTAILLÉ : les cinq clés sont lues, conservées exactement (\"\" ≠ 0 ≠ \"0\") et réécrites", () => {
  const sim = { charges_copro_initiales: "1000", assurance_pno_initiale: "", honoraires_gerance_initiales: 0, gli_initiales: "0", taxe_fonciere_initiale: "900,5" };
  const e = etudeFromLegacyBienEntry(legacyProj({}, sim));
  assert.strictEqual(e.scenario.chargesCoproInitiales, "1000");
  assert.strictEqual(e.scenario.assurancePnoInitiale, "");
  assert.strictEqual(e.scenario.honorairesGeranceInitiales, 0);
  assert.strictEqual(e.scenario.gliInitiales, "0");
  assert.strictEqual(e.scenario.taxeFonciereInitiale, "900,5");
  const back = legacyBienEntryFromEtude(e);
  for (const k of CLES_LEGACY) assert.ok(Object.is(back.simHypotheses[k], sim[k]), k);
});

test("ancien scénario : une seule des cinq clés présente (saisie partielle) → les quatre autres restent null (non inventées) et ne sont pas écrites", () => {
  const e = etudeFromLegacyBienEntry(legacyProj({}, { gli_initiales: "250" }));
  assert.strictEqual(e.scenario.gliInitiales, "250");
  for (const c of CHAMPS.filter((x) => x !== "gliInitiales")) assert.strictEqual(e.scenario[c], null, c);
  const back = legacyBienEntryFromEtude(e);
  assert.deepEqual(CLES_LEGACY.filter((k) => k in back.simHypotheses), ["gli_initiales"]);
});

test("engineInputs — les cinq clés ne sont transmises au moteur que pour un scénario détaillé, valeurs telles quelles ; scénario legacy : aucune clé ; rétrospectif : {}", () => {
  const legacyE = etudeFromLegacyBienEntry(legacyProj());
  const sLegacy = engineInputsFromEtude(legacyE).simHypotheses;
  for (const k of CLES_LEGACY) assert.ok(!(k in sLegacy), k);
  assert.equal(sLegacy.charges_pct_loyers, 30);
  const det = etudeFromLegacyBienEntry(legacyProj({}, { charges_copro_initiales: "", gli_initiales: 0 }));
  const sDet = simHypothesesForEngine(det);
  assert.strictEqual(sDet.charges_copro_initiales, "");
  assert.strictEqual(sDet.gli_initiales, 0);
  assert.ok(!("assurance_pno_initiale" in sDet));
  const nouvelle = createEtude({ id: "N", mode: MODES.PROJECTION });
  const sNew = simHypothesesForEngine(nouvelle);
  for (const k of CLES_LEGACY) assert.strictEqual(sNew[k], "", `${k} : nouvelle projection détaillée, non renseignée`);
  const retro = createEtude({ id: "R", mode: MODES.RETROSPECTIVE });
  assert.deepEqual(engineInputsFromEtude(retro).simHypotheses, {});
});

test("engineInputs — aucune mutation (Étude gelée) et objets neufs", () => {
  const e = gele(etudeFromLegacyBienEntry(legacyProj({}, { charges_copro_initiales: "1000" })));
  const a = simHypothesesForEngine(e), b = simHypothesesForEngine(e);
  assert.deepEqual(a, b);
  assert.notEqual(a, b);
});
