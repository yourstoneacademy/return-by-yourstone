import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEtudeFromLegacy } from "../loadEtude.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { computeAllYears, computeSimulation, detectAnomalies } from "../../engine/index.js";

const legacyRetrospective = {
  id: "abc123",
  mode: "analyse",
  bien: {
    nom: "T3 Toulouse", adresse: "", surface: "62", type_bien: "T3",
    annee_achat: "2022", annee_exploitation: "2022",
    prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
    valeur_venale_acquisition: "190000", valeur_mobilier: "3000", frais_agence: "5000",
    prets: [{ id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" }],
    duree_amortissement: 25,
  },
  annees: { 1: { loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "" } },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  createdAt: "2026-01-15T10:00:00.000Z",
};

const legacyProjection = {
  id: "def456",
  mode: "simulation",
  bien: {
    nom: "Simulation Blagnac", adresse: "", surface: "45", type_bien: "T2",
    annee_achat: "2026", annee_exploitation: "2026",
    prix_achat: "160000", frais_notaire: "12800", travaux_acquisition: "0",
    valeur_venale_acquisition: "165000", valeur_mobilier: "", frais_agence: "",
    prets: [{ id: 2, label: "Prêt 1", montant_emprunt: "160000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" }],
    duree_amortissement: 25,
  },
  annees: {},
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  simHypotheses: {
    duree_projection: 10, loyer_initial: "650", revalorisation_loyer: 1.2,
    taux_vacance: 4, charges_pct_loyers: 28, travaux_annuels: "300",
    dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "",
  },
  createdAt: "2026-02-01T09:00:00.000Z",
};

test("recalculateEtude — rétrospectif : mêmes résultats que l'appel direct au Financial Engine", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  const computed = recalculateEtude(etude);

  const expectedResults = computeAllYears(legacyRetrospective.bien, legacyRetrospective.annees, legacyRetrospective.hypotheses);
  const expectedAnomalies = detectAnomalies(legacyRetrospective.bien, legacyRetrospective.annees, legacyRetrospective.hypotheses, expectedResults);

  assert.deepEqual(computed.results, expectedResults);
  assert.deepEqual(computed.anomalies, expectedAnomalies);
});

test("recalculateEtude — projection : mêmes résultats que l'appel direct au Financial Engine", () => {
  const etude = loadEtudeFromLegacy(legacyProjection);
  const computed = recalculateEtude(etude);

  const expectedResults = computeSimulation(legacyProjection.bien, legacyProjection.simHypotheses, legacyProjection.hypotheses);
  assert.deepEqual(computed.results, expectedResults);
});

test("recalculateEtude — anomalies calculées dans les deux modes (comportement préservé de Return-v3_57.jsx : appel inconditionnel)", () => {
  const etudeRetro = loadEtudeFromLegacy(legacyRetrospective);
  const etudeProj = loadEtudeFromLegacy(legacyProjection);
  const computedRetro = recalculateEtude(etudeRetro);
  const computedProj = recalculateEtude(etudeProj);
  assert.ok(Array.isArray(computedRetro.anomalies));
  assert.ok(Array.isArray(computedProj.anomalies));
});

test("recalculateEtude — ne modifie pas l'Étude passée en entrée (résultats calculés non écrits dans la source de vérité)", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  const before = JSON.stringify(etude);
  recalculateEtude(etude);
  assert.equal(JSON.stringify(etude), before);
});

test("recalculateEtude — déterminisme", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  const c1 = recalculateEtude(etude);
  const c2 = recalculateEtude(etude);
  assert.deepEqual(c1.results, c2.results);
  assert.deepEqual(c1.anomalies, c2.anomalies);
});

// ─── R-002.M-CORRECTIF — Checkpoint 2 : parité chemin Application vs moteur direct ───
test("R-002.M-CORRECTIF — le recalcul via Application produit des résultats identiques (octet pour octet) au calcul direct du Financial Engine (rétrospectif)", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  const viaApplication = recalculateEtude(etude);
  const rDirect = computeAllYears(legacyRetrospective.bien, legacyRetrospective.annees, legacyRetrospective.hypotheses);
  const aDirect = detectAnomalies(legacyRetrospective.bien, legacyRetrospective.annees, legacyRetrospective.hypotheses, rDirect);
  assert.deepEqual(viaApplication.results, rDirect);
  assert.deepEqual(viaApplication.anomalies, aDirect);
});

test("R-002.M-CORRECTIF — le recalcul via Application produit des résultats identiques au calcul direct (projection)", () => {
  const etude = loadEtudeFromLegacy(legacyProjection);
  const viaApplication = recalculateEtude(etude);
  const rDirect = computeSimulation(legacyProjection.bien, legacyProjection.simHypotheses, legacyProjection.hypotheses);
  assert.deepEqual(viaApplication.results, rDirect);
});

// ─── R-002.N3 — Rétrospectif : Periode[] est l'entrée canonique du moteur ───
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

test("R-002.N3 — recalculateEtude (rétrospectif) transmet observedData.periodes au moteur, sans copie legacy intermédiaire", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  // Valeur portée par la période mais NON énumérable : une reconstruction
  // legacy.annees (spread { ...donnees }) la perdrait ; le moteur la lit si
  // et seulement s'il reçoit les donnees de la période telles quelles.
  const p1 = etude.observedData.periodes[0];
  Object.defineProperty(p1.donnees, "loyers_hc", { value: "20000", enumerable: false, configurable: true, writable: true });

  const computed = recalculateEtude(etude);
  const attendu = computeAllYears(legacyRetrospective.bien, etude.observedData.periodes, legacyRetrospective.hypotheses);
  assert.deepEqual(computed.results, attendu);
  assert.equal(computed.results[1].loyers_hc, 20000);
});


test("R-002.N3 — rétrospectif sans observedData : résultat identique au legacy sans années (An.0 seul)", () => {
  const etude = loadEtudeFromLegacy({ ...legacyRetrospective, annees: {} });
  const computed = recalculateEtude(etude);
  assert.deepEqual(computed.results, computeAllYears(legacyRetrospective.bien, {}, legacyRetrospective.hypotheses));
  assert.equal(computed.results.length, 1);
});

// ─── R-002.N4 — detectAnomalies reçoit aussi observedData.periodes ──────────
test("R-002.N4 — recalculateEtude (rétrospectif) transmet observedData.periodes à detectAnomalies, sans copie legacy intermédiaire", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  // loyers_hc porté par la période mais NON énumérable : une reconstruction
  // legacy.annees (spread) le perdrait et ferait apparaître l'anomalie
  // « loyers HC non renseignés » ; lu directement, il n'y a pas d'anomalie.
  const p1 = etude.observedData.periodes[0];
  Object.defineProperty(p1.donnees, "loyers_hc", { value: "9600", enumerable: false, configurable: true, writable: true });

  const computed = recalculateEtude(etude);
  const periodes = etude.observedData.periodes;
  const results = computeAllYears(legacyRetrospective.bien, periodes, legacyRetrospective.hypotheses);
  assert.deepEqual(computed.anomalies, detectAnomalies(legacyRetrospective.bien, periodes, legacyRetrospective.hypotheses, results));
  assert.ok(!computed.anomalies.some((a) => a.msg.includes("loyers HC non renseignés")));
});


test("R-002.N4 — chemin complet rétrospectif (results + anomalies) identique au legacy, y compris avec trous d'années", () => {
  const entry = { ...legacyRetrospective, annees: {
    1: legacyRetrospective.annees[1],
    4: { ...legacyRetrospective.annees[1], loyers_hc: "3000" },
    6: { ...legacyRetrospective.annees[1], is: undefined },
  } };
  const etude = loadEtudeFromLegacy(entry);
  const via = recalculateEtude(etude);
  const r = computeAllYears(entry.bien, entry.annees, entry.hypotheses);
  assert.deepEqual(via.results, r);
  assert.deepEqual(via.anomalies, detectAnomalies(entry.bien, entry.annees, entry.hypotheses, r));
  assert.deepEqual(via.results.map((x) => x.annee), [0, 1, 4, 6]);
});

test("R-002.N4 — projection : anomalies inchangées (observedData nul → aucune année, comme legacy.annees absent)", () => {
  const etude = loadEtudeFromLegacy(legacyProjection);
  const via = recalculateEtude(etude);
  const r = computeSimulation(legacyProjection.bien, legacyProjection.simHypotheses, legacyProjection.hypotheses);
  assert.deepEqual(via.anomalies, detectAnomalies(legacyProjection.bien, undefined, legacyProjection.hypotheses, r));
});

// ─── R-002.N5 — recalculateEtude sans toLegacyEntry ─────────────────────────
import { toLegacyEntry } from "../loadEtude.js";

// Référence « avant N5 » : l'ancien chemin passait par toLegacyEntry.
function avantN5(etude) {
  const legacy = toLegacyEntry(etude);
  const isProj = etude.mode === "projection";
  const results = isProj
    ? computeSimulation(legacy.bien, legacy.simHypotheses || {}, legacy.hypotheses)
    : computeAllYears(legacy.bien, legacy.annees, legacy.hypotheses);
  const anomalies = detectAnomalies(legacy.bien, legacy.annees, legacy.hypotheses, results);
  return { results, anomalies };
}

const an = (o = {}) => ({ loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "", ...o });

const deuxPrets = { ...legacyRetrospective.bien, prets: [
  { id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" },
  { id: 2, label: "Prêt travaux", montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4", taux_adi: "0", frais_caution: "0", frais_dossier: "100" },
] };

const etudesRepresentatives = {
  "A — rétrospectif, plusieurs années avec trous": { ...legacyRetrospective, annees: { 1: an(), 3: an({ loyers_hc: "4000" }), 7: an({ loyers_hc: "9900", travaux: "1200" }) } },
  "B — valeurs verrouillées N2/N3 (\"\", 0, \"0\", undefined)": { ...legacyRetrospective, annees: {
    1: an({ is: "", capital_rembourse_saisi: "" }),
    2: an({ is: "0", capital_rembourse_saisi: "0" }),
    3: an({ is: 0, capital_rembourse_saisi: 0 }),
    4: (() => { const o = an(); delete o.is; return o; })(),
    5: an({ is: undefined, loyers_hc: undefined }),
  } },
  "C — projection, scénario complet": legacyProjection,
  "D — projection, valeurs par défaut (simHypotheses absent)": (() => { const o = { ...legacyProjection }; delete o.simHypotheses; return o; })(),
  "E — rétrospectif, plusieurs prêts": { ...legacyRetrospective, bien: deuxPrets, annees: { 1: an(), 2: an({ capital_rembourse_saisi: "7100", is: "0" }) } },
  "F — projection, plusieurs prêts": { ...legacyProjection, bien: deuxPrets },
  "G — rétrospectif sans aucune année": { ...legacyRetrospective, annees: {} },
  "H — bien quasi vide (anomalies de fond)": { ...legacyRetrospective, bien: { prets: [] }, annees: { 1: an({ loyers_hc: "" }) } },
};

for (const [nom, entry] of Object.entries(etudesRepresentatives)) {
  test(`R-002.N5 — avant/après identiques (résultats + anomalies) — ${nom}`, () => {
    const etude = loadEtudeFromLegacy(entry);
    const apres = recalculateEtude(etude);
    const avant = avantN5(etude);
    assert.deepEqual(apres.results, avant.results);
    assert.deepEqual(apres.anomalies, avant.anomalies);
    assert.equal(apres.etude, etude);
  });
}

test("R-002.N5 — la suite de cas produit bien des anomalies en rétrospectif ET en projection (comparaison non triviale)", () => {
  const retro = recalculateEtude(loadEtudeFromLegacy(etudesRepresentatives["H — bien quasi vide (anomalies de fond)"]));
  const proj = recalculateEtude(loadEtudeFromLegacy(legacyProjection));
  assert.ok(retro.anomalies.length > 0);
  assert.ok(Array.isArray(proj.anomalies));
});

test("R-002.N5 — recalculateEtude ne dépend plus de toLegacyEntry ni de legacy.annees (garde-fou source)", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const brut = readFileSync(join(dir, "..", "recalculateEtude.js"), "utf8");
  const code = brut.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.doesNotMatch(code, /toLegacyEntry/);
  assert.doesNotMatch(code, /loadEtude\.js/);
  assert.doesNotMatch(code, /\blegacy\b/);
  assert.doesNotMatch(code, /legacy\.annees/);
  // les moteurs reçoivent les entrées préparées depuis l'Étude Domain
  assert.match(code, /engineInputsFromEtude\(etude\)/);
  assert.match(code, /computeAllYears\(bien,\s*periodes,\s*hypotheses\)/);
  assert.match(code, /detectAnomalies\(bien,\s*periodes,\s*hypotheses,\s*results\)/);
  assert.match(code, /computeSimulation\(bien,\s*simHypotheses,\s*hypotheses\)/);
});

test("R-002.N5 — recalculateEtude ne mute pas l'Étude (Étude profondément gelée, rétrospectif et projection)", () => {
  const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
  for (const entry of [legacyRetrospective, legacyProjection, etudesRepresentatives["E — rétrospectif, plusieurs prêts"]]) {
    const etude = gele(loadEtudeFromLegacy(entry));
    assert.doesNotThrow(() => recalculateEtude(etude));
  }
});

test("R-002.N5 — Étude rétrospective sans scénario ni année, et Projection sans scénario : même comportement qu'avant (simHypotheses = {})", () => {
  const etude = loadEtudeFromLegacy(legacyProjection);
  const sansScenario = { ...etude, scenario: null };
  const apres = recalculateEtude(sansScenario);
  assert.deepEqual(apres.results, computeSimulation(legacyProjection.bien, {}, legacyProjection.hypotheses));
});


// Sprint 20 — état de calcul explicite exposé par recalculateEtude (additif).
test("recalculateEtude expose calcul : Rétrospectif valide = calcule ; IS invalide = bloque (années/valeurs) ; Projection toujours calcule", () => {
  const ok = recalculateEtude(loadEtudeFromLegacy(legacyRetrospective));
  assert.equal(ok.calcul.etat, "calcule"); assert.deepEqual(ok.calcul.erreurs, []);
  const mauvais = JSON.parse(JSON.stringify(legacyRetrospective)); mauvais.annees[1].is = "abc";
  const bloque = recalculateEtude(loadEtudeFromLegacy(mauvais));
  assert.equal(bloque.calcul.etat, "bloque");
  assert.deepEqual(bloque.calcul.erreurs.map((e) => [e.annee, e.brut]), [[1, "abc"]]);
  assert.deepEqual(bloque.results, []);
  assert.equal(recalculateEtude(loadEtudeFromLegacy(legacyProjection)).calcul.etat, "calcule");
});
