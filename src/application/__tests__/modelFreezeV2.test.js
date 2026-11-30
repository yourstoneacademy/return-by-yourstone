import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApplication, createRetrospectiveFromProjection, comparerPeriodes, projectionResultsToPeriodes, toLegacyEntry } from "../index.js";
import { chargesCourantesAgregees } from "../chargesCourantesAgregees.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { loadEtudeFromLegacy } from "../loadEtude.js";
import { computeAllYears, detectAnomalies, computeSimulation } from "../../engine/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { POSTES_CHARGES_COURANTES, CHAMPS_ANNUELS } from "../../domain/index.js";
import {
  performCreateStudy, performCreateRetrospectiveFromProjection, performUpdateHypotheses, performUpdateScenario,
  performUpdateBienChamp, performSetPeriode, performAddFinancement,
} from "../../ui/studyActions.js";
import { CAS_PROJECTION } from "../../engine/__tests__/fixtures/casReference.js";

// Sprint 13 — Model Freeze V2 : paramètres d'analyse, agrégat dérivé, identité financière, indépendance.

const KEY = "sl_biens_v1";
const build = () => {
  const storage = createInMemoryStorage();
  const etudeRepository = createEtudeRepository(storage);
  return { storage, etudeRepository, application: createApplication({ etudeRepository }) };
};
const rawOf = (storage) => JSON.parse(storage.getItem(KEY) || "[]");
const per = (annee, donnees) => ({ annee, donnees });
const { base } = CAS_PROJECTION;

function projection(application, { actualisation = 5, revalorisation = 3 } = {}) {
  const p = performCreateStudy(application, { nom: "T3 Blagnac", type_bien: "T3", mode: "simulation", annee_achat: "2024", annee_exploitation: "2025" }).etude;
  performUpdateBienChamp(application, p.id, { prix_achat: "160000", frais_notaire: "12800" });
  performAddFinancement(application, p.id, { montant_emprunt: "150000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" });
  performUpdateHypotheses(application, p.id, { taux_actualisation: actualisation, taux_revalorisation: revalorisation, taux_is: 17, taux_is_seuil: 40000 });
  performUpdateScenario(application, p.id, { duree_projection: 6, loyer_initial: "900", taux_vacance: 5, charges_pct_loyers: 25, travaux_annuels: "300" });
  return application.getStudy(p.id);
}

// ─── A. Paramètres d'analyse : copiés Projection → Rétrospectif ─────────────
test("TEST A1 — la rétrospective créée depuis une Projection reprend tauxActualisation et tauxRevalorisation EXACTS de la Projection (valeurs saisies et valeurs par défaut)", () => {
  const { application } = build();
  const p = projection(application, { actualisation: 5, revalorisation: 3 });
  assert.equal(p.parametresAnalyse.tauxActualisation, 5);
  assert.equal(p.parametresAnalyse.tauxRevalorisation, 3);
  const r = performCreateRetrospectiveFromProjection(application, p.id).etude;
  assert.deepEqual(r.parametresAnalyse, p.parametresAnalyse);
  assert.equal(r.parametresAnalyse.tauxActualisation, 5);
  assert.equal(r.parametresAnalyse.tauxRevalorisation, 3);
  assert.deepEqual(Object.keys(r.parametresAnalyse), Object.keys(p.parametresAnalyse), "aucun autre paramètre ajouté ni retiré");
  // valeurs par défaut conservées telles quelles (pas de défaut recalculé)
  const defaut = performCreateStudy(application, { nom: "Défauts", mode: "simulation" }).etude;
  const rd = performCreateRetrospectiveFromProjection(application, defaut.id).etude;
  assert.deepEqual(rd.parametresAnalyse, defaut.parametresAnalyse);
});

test("TEST A1 bis — persisté puis rechargé : hypotheses legacy de la rétrospective = celles de la Projection (taux_actualisation, taux_revalorisation)", () => {
  const { application, storage } = build();
  const p = projection(application, { actualisation: 6.5, revalorisation: 1.5 });
  const { legacyEntry } = performCreateRetrospectiveFromProjection(application, p.id);
  assert.equal(legacyEntry.hypotheses.taux_actualisation, 6.5);
  assert.equal(legacyEntry.hypotheses.taux_revalorisation, 1.5);
  const raw = rawOf(storage).find((e) => e.id === legacyEntry.id);
  assert.equal(raw.hypotheses.taux_actualisation, 6.5);
  assert.equal(raw.hypotheses.taux_revalorisation, 1.5);
  const rechargee = createApplication({ etudeRepository: createEtudeRepository(storage) }).getStudy(legacyEntry.id);
  assert.equal(rechargee.parametresAnalyse.tauxActualisation, 6.5);
  assert.equal(rechargee.parametresAnalyse.tauxRevalorisation, 1.5);
});

test("TEST A2 — paramètres d'analyse indépendants : modifier ceux de la rétrospective ne modifie pas la Projection, et inversement", () => {
  const { application } = build();
  const p = projection(application);
  const r = performCreateRetrospectiveFromProjection(application, p.id).etude;
  const avantP = JSON.stringify(application.getStudy(p.id).parametresAnalyse);
  performUpdateHypotheses(application, r.id, { taux_actualisation: 9, taux_revalorisation: 0.5 });
  assert.equal(JSON.stringify(application.getStudy(p.id).parametresAnalyse), avantP);
  const avantR = JSON.stringify(application.getStudy(r.id).parametresAnalyse);
  performUpdateHypotheses(application, p.id, { taux_actualisation: 11, taux_revalorisation: 7 });
  assert.equal(JSON.stringify(application.getStudy(r.id).parametresAnalyse), avantR);
});

test("TEST A2 bis — copie profonde : dépôt renvoyant toujours la même instance, aucune référence partagée sur parametresAnalyse, mutation de la copie sans effet sur la source", () => {
  const { application } = build();
  const p = projection(application);
  const source = structuredClone(application.getStudy(p.id));
  const reference = JSON.stringify(source);
  const depot = { get: (id) => (id === p.id ? source : null), save: () => {} };
  const r = createRetrospectiveFromProjection(depot, p.id, "R-mem");
  assert.notStrictEqual(r.parametresAnalyse, source.parametresAnalyse);
  r.parametresAnalyse.tauxActualisation = "MUTÉ";
  assert.equal(JSON.stringify(source), reference);
});

test("TESTS F16–F21 (Sprint 12 inchangé) — même Bien.id, nouvel Etude.id, mode rétrospectif, scenario null, observedData vide, investissement copié indépendant, trajectoire copiée", () => {
  const { application } = build();
  const p = projection(application);
  const r = performCreateRetrospectiveFromProjection(application, p.id).etude;
  assert.strictEqual(r.investissement.bien.id, p.investissement.bien.id);
  assert.notEqual(r.id, p.id);
  assert.equal(r.mode, "retrospective");
  assert.strictEqual(r.scenario, null);
  assert.deepEqual(r.observedData.periodes, []);
  for (const part of ["bien", "acquisition", "financements", "fiscalite"]) {
    assert.notStrictEqual(r.investissement[part], p.investissement[part], part);
    assert.deepEqual(r.investissement[part], p.investissement[part], part);
  }
  assert.deepEqual(r.trajectoire, p.trajectoire);
  assert.ok(!("anneeAchat" in r.investissement.acquisition));
  assert.equal(r.trajectoire.anneeAchat, "2024");
});

// ─── C. Agrégat dérivé ──────────────────────────────────────────────────────
test("TEST C6 — agrégat dérivé : somme des cinq postes (hors travaux) pour toute Periode.donnees", () => {
  assert.strictEqual(chargesCourantesAgregees({ charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", travaux: "99999" }), 2800);
  assert.strictEqual(chargesCourantesAgregees({ charges_copro: 800, assurance_pno: 150, honoraires_gerance: 700, gli: 250, taxe_fonciere: 900 }), 2800, "valeurs numériques (Periode projetée)");
});

test("TEST C7 — au moins un poste renseigné : les postes vides comptent 0 (règle N10 conservée)", () => {
  assert.strictEqual(chargesCourantesAgregees({ charges_copro: "100", assurance_pno: "", honoraires_gerance: "50", gli: undefined, taxe_fonciere: "200" }), 350);
  assert.strictEqual(chargesCourantesAgregees({ gli: "0" }), 0, "un seul poste à \"0\" : renseigné, agrégat 0");
  assert.strictEqual(chargesCourantesAgregees({ taxe_fonciere: 0 }), 0);
});

test("TEST C8 — les cinq postes absents / vides / blancs : agrégat manquant (undefined), jamais 0", () => {
  for (const d of [{}, undefined, null, { loyers_hc: "9600" }, Object.fromEntries(POSTES_CHARGES_COURANTES.map((p) => [p, ""])), Object.fromEntries(POSTES_CHARGES_COURANTES.map((p) => [p, "  "])), { charges_copro: null, assurance_pno: undefined, honoraires_gerance: "", gli: " ", taxe_fonciere: "\u00A0" }]) {
    assert.strictEqual(chargesCourantesAgregees(d), undefined, JSON.stringify(d));
  }
});

test("TEST C9 — aucun agrégat persisté comme champ canonique : ni dans le contrat, ni dans observedData, ni dans le stockage legacy, ni dans l'entrée exportée", () => {
  const { application, storage } = build();
  const p = projection(application);
  const r = performCreateRetrospectiveFromProjection(application, p.id).etude;
  performSetPeriode(application, r.id, 1, { loyers_hc: "9600", charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", capital_rembourse_saisi: "" });
  const rb = application.getStudy(r.id);
  assert.ok(!CHAMPS_ANNUELS.includes("charges_courantes_agregees"));
  assert.ok(!("charges_courantes_agregees" in rb.observedData.periodes[0].donnees));
  assert.ok(!JSON.stringify(rawOf(storage)).includes("charges_courantes_agregees"), "rien dans sl_biens_v1");
  assert.ok(!JSON.stringify(toLegacyEntry(rb)).includes("charges_courantes_agregees"));
  assert.ok(!JSON.stringify(application.exportPortfolio("3.57")).includes("charges_courantes_agregees"));
  assert.strictEqual(chargesCourantesAgregees(rb.observedData.periodes[0].donnees), 2800, "mais calculable à la volée depuis les cinq postes");
  // la Projection recalculée ne persiste rien non plus
  application.recalculateStudy(p.id);
  assert.ok(!JSON.stringify(rawOf(storage)).includes("charges_courantes_agregees"));
});

test("comparateur (Sprint 14) — les cinq postes sont comparés poste à poste ; l'agrégat dérivé reste calculable (règle N10) mais n'est plus un champ de comparaison ni de Periode", () => {
  const cinq = { charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900" };
  const sortie = comparerPeriodes({ periodesProjetees: [per(1, { charges_copro: 800, assurance_pno: 150, honoraires_gerance: 700, gli: 250, taxe_fonciere: 900 })], periodesObservees: [per(1, { ...cinq, gli: "300" })] });
  const champs = sortie[0].comparaisons.map((c) => c.champ);
  assert.ok(!champs.includes("charges_courantes_agregees"));
  assert.deepEqual(sortie[0].comparaisons.filter((c) => POSTES_CHARGES_COURANTES.includes(c.champ)).map((c) => [c.champ, c.ecartAbsolu, c.statut]),
    [["charges_copro", 0, "COMPARABLE"], ["assurance_pno", 0, "COMPARABLE"], ["honoraires_gerance", 0, "COMPARABLE"], ["gli", 50, "COMPARABLE"], ["taxe_fonciere", 0, "COMPARABLE"]]);
  // l'agrégat reste une valeur dérivée calculable à la volée (règle N10), des deux côtés
  assert.strictEqual(chargesCourantesAgregees({ charges_copro: 800, assurance_pno: 150, honoraires_gerance: 700, gli: 250, taxe_fonciere: 900 }), 2800);
  assert.strictEqual(chargesCourantesAgregees({ loyers_hc: "1" }), undefined);
  // un ancien scénario n'a aucun poste côté Projection : DONNEE_MANQUANTE, jamais une valeur inventée
  const ancien = comparerPeriodes({ periodesProjetees: [per(1, { loyers_hc: 100 })], periodesObservees: [per(1, cinq)] });
  for (const p of POSTES_CHARGES_COURANTES) {
    const c = ancien[0].comparaisons.find((x) => x.champ === p);
    assert.deepEqual([c.statut, c.projection, c.retrospectif], ["DONNEE_MANQUANTE", null, Number(cinq[p])], p);
  }
});

// ─── D. Identité financière ─────────────────────────────────────────────────
test("TEST D12 — résultats financiers identiques : le chemin canonique (Domain + vue moteur) = le moteur appelé directement avec la saisie legacy, toutes variantes du capital et les cinq postes", () => {
  const an = (o = {}) => ({ loyers_hc: "9600", charges_encaissees: "0", autres_produits: "", charges_copro: "800", travaux: "1200", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "", ...o });
  const variantes = ["", undefined, null, 0, "0", "-50", "abc", "7100", 4200.5];
  for (const cap of variantes) {
    const annees = { 1: an({ capital_rembourse_saisi: cap }), 3: an({ loyers_hc: "4000", capital_rembourse_saisi: cap }), 6: an({ is: "0", gli: "" }) };
    if (cap === undefined) for (const a of Object.values(annees)) delete a.capital_rembourse_saisi;
    const entry = { id: "r", mode: "analyse", bien: { ...base.bien, id: "b" }, annees, hypotheses: base.hyp };
    const etude = loadEtudeFromLegacy(entry);
    const out = recalculateEtude(etude);
    const direct = computeAllYears(entry.bien, annees, base.hyp);
    assert.deepEqual(out.results, direct, `résultats (capital=${String(cap)})`);
    assert.deepEqual(out.anomalies, detectAnomalies(entry.bien, annees, base.hyp, direct), `anomalies (capital=${String(cap)})`);
  }
});

test("TEST D12 bis — Projection : résultats, anomalies et Periode projetées inchangés ; la Periode projetée porte capital_rembourse (nom canonique) avec la même valeur que le moteur", () => {
  const sim = { ...base.sim, duree_projection: 5 };
  const entry = { id: "p", mode: "simulation", bien: { ...base.bien, id: "b" }, annees: {}, hypotheses: base.hyp, simHypotheses: sim };
  const out = recalculateEtude(loadEtudeFromLegacy(entry));
  const direct = computeSimulation(base.bien, sim, base.hyp);
  assert.deepEqual(out.results, direct);
  out.periodesProjetees.forEach((pp, i) => {
    assert.strictEqual(pp.donnees.capital_rembourse, direct[i + 1].capital_rembourse);
    assert.ok(!("capital_rembourse_saisi" in pp.donnees));
  });
});

// ─── G. Indépendance des données annuelles ──────────────────────────────────
test("TEST G22/G23 — modifier les données annuelles de la rétrospective ne modifie pas la Projection source ; les Periode projetées sont des copies (muter n'altère pas results)", () => {
  const { application, storage } = build();
  const p = projection(application);
  const r = performCreateRetrospectiveFromProjection(application, p.id).etude;
  const avantProjRaw = JSON.stringify(rawOf(storage).find((e) => e.id === p.id));
  performSetPeriode(application, r.id, 1, { loyers_hc: "9000", capital_rembourse_saisi: "7100", charges_copro: "800" });
  performSetPeriode(application, r.id, 2, { loyers_hc: "9100" });
  assert.equal(JSON.stringify(rawOf(storage).find((e) => e.id === p.id)), avantProjRaw);
  assert.equal(application.getStudy(p.id).observedData, null);
  // muter les objets rendus n'altère ni le stockage ni les chargements suivants
  const rb = application.getStudy(r.id);
  rb.observedData.periodes[0].donnees.loyers_hc = "MUTÉ";
  assert.equal(application.getStudy(r.id).observedData.periodes[0].donnees.loyers_hc, "9000");
  const results = computeSimulation(base.bien, base.sim, base.hyp);
  const copie = JSON.stringify(results);
  const periodes = projectionResultsToPeriodes(results, base.sim);
  periodes[0].donnees.loyers_hc = "MUTÉ"; periodes[0].donnees.capital_rembourse = "MUTÉ";
  assert.equal(JSON.stringify(results), copie);
});

test("architecture — Sprint 13 sans Supabase / Suite / React ; moteurs et recalcul non modifiés par ce sprint", () => {
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const f of ["domain/adapters/periodeLegacy.js", "domain/champsAnnuels.js", "application/chargesCourantesAgregees.js", "application/comparerEtudes.js", "application/createRetrospectiveFromProjection.js"]) {
    assert.doesNotMatch(code(f), /supabase|yourstone[-_ ]?suite|from\s+["']react["']|localStorage/i, f);
  }
  for (const f of ["engine/computeSimulation.js", "engine/computeAllYears.js", "engine/detectAnomalies.js", "application/recalculateEtude.js"]) {
    assert.doesNotMatch(code(f), /capital_rembourse\b(?!_)\s*[:=]\s*d\.|periodeLegacy|donneesVueMoteur/, f);
  }
});
