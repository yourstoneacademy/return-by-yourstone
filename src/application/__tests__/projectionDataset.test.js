import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { projectionResultsToPeriodes, MATRICE_CONVERGENCE_PROJECTION } from "../projectionPeriodes.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { loadEtudeFromLegacy } from "../loadEtude.js";
import { computeSimulation } from "../../engine/index.js";
import { CHAMPS_ANNUELS } from "../../domain/index.js";
import { CAS_PROJECTION } from "../../engine/__tests__/fixtures/casReference.js";

// R-002.N7 — Dataset annuel Projection : propagation, absence de double comptage,
// intégration. (La non-régression financière est dans engine/__tests__/nonRegressionN7.test.js.)

const { base } = CAS_PROJECTION;
const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const simPeriodes = (bien, sim, hyp) => {
  const results = computeSimulation(bien, sim, hyp);
  return { results, periodes: projectionResultsToPeriodes(results, sim) };
};
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
// Sprint 14 : scénario DÉTAILLÉ (cinq montants initiaux €/an, année 1). base.sim = ancien scénario (fallback legacy).
const POSTES_5 = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];
const INIT = { charges_copro: "1000", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900" };
const detail = (o = {}) => ({ charges_copro_initiales: INIT.charges_copro, assurance_pno_initiale: INIT.assurance_pno, honoraires_gerance_initiales: INIT.honoraires_gerance, gli_initiales: INIT.gli, taxe_fonciere_initiale: INIT.taxe_fonciere, ...o });

// ─── A. Dataset ─────────────────────────────────────────────────────────────
for (const duree of [1, 2, 5, 12, 20]) {
  test(`dataset — Projection ${duree} an(s) : une Periode par année d'exploitation, ordonnées, An.0 absent`, () => {
    const { results, periodes } = simPeriodes(base.bien, { ...base.sim, duree_projection: duree }, base.hyp);
    assert.equal(periodes.length, duree);
    assert.deepEqual(periodes.map((p) => p.annee), Array.from({ length: duree }, (_, i) => i + 1));
    assert.ok(!periodes.some((p) => p.annee === 0));
    assert.equal(results[0].annee, 0, "An.0 reste dans results");
  });
}

test("dataset — année 1 conservée : valeurs identiques aux lignes de résultat, à l'hypothèse travaux et aux montants initiaux des cinq postes", () => {
  const sim = { ...base.sim, ...detail() };
  const { results, periodes } = simPeriodes(base.bien, sim, base.hyp);
  const p1 = periodes[0].donnees, r1 = results[1];
  assert.strictEqual(p1.loyers_hc, r1.loyers_hc);
  assert.strictEqual(p1.interets_emprunt, r1.interets);
  assert.strictEqual(p1.capital_rembourse, r1.capital_rembourse);
  assert.strictEqual(p1.dotation_amortissement, r1.dotation_amort);
  assert.strictEqual(p1.adi, r1.adi);
  assert.strictEqual(p1.is, r1.is);
  assert.strictEqual(p1.travaux, sim.travaux_annuels);
  for (const poste of POSTES_5) assert.strictEqual(p1[poste], Number(INIT[poste]), `${poste} An.1 = montant initial (coefficient 1)`);
  assert.ok(!("charges_courantes_agregees" in p1), "plus d'agrégat dans la Periode");
});

test("dataset — jamais plus de clés que celles du modèle : 12 champs canoniques (scénario détaillé), 7 pour un ancien scénario ; aucun agrégat, rien d'autre", () => {
  const attendues = new Set(["loyers_hc", "travaux", "dotation_amortissement", "interets_emprunt", "adi", "capital_rembourse", "is", ...POSTES_5]);
  for (const p of simPeriodes(base.bien, { ...base.sim, ...detail() }, base.hyp).periodes) assert.deepEqual(new Set(Object.keys(p.donnees)), attendues);
  assert.deepEqual([...attendues].filter((k) => !CHAMPS_ANNUELS.includes(k)), [], "tout est dans le contrat canonique");
  for (const p of simPeriodes(base.bien, base.sim, base.hyp).periodes) {
    assert.deepEqual(new Set(Object.keys(p.donnees)), new Set(["loyers_hc", "travaux", "dotation_amortissement", "interets_emprunt", "adi", "capital_rembourse", "is"]));
  }
});

// ─── B. Propagation ─────────────────────────────────────────────────────────
test("propagation — charges constantes par défaut : travaux et dotation identiques de l'année 1 à l'année N ; [adapté Sprint 25] ADI décroissante avec le CRD (5 ans et 20 ans)", () => {
  for (const duree of [2, 5, 20]) {
    const { periodes } = simPeriodes(base.bien, { ...base.sim, duree_projection: duree }, base.hyp);
    for (const champ of ["travaux", "dotation_amortissement"]) {
      for (const p of periodes) assert.strictEqual(p.donnees[champ], periodes[0].donnees[champ], `${champ} An.${p.annee} (durée ${duree})`);
    }
    // Sprint 25 — ADAPTATION JUSTIFIÉE : l'ADI n'est plus constante ; elle suit le capital restant dû (CRD début d'année) : année 1 = valeur
    // historique (capital initial × taux), puis décroissante.
    for (let i = 1; i < periodes.length; i++) assert.ok(periodes[i].donnees.adi < periodes[i - 1].donnees.adi, `adi décroît An.${periodes[i].annee} (durée ${duree})`);
  }
});

test("propagation — loyers : règle de revalorisation EXISTANTE, inchangée (loyer × 12 × (1+reval)^(a−1) × (1−vacance))", () => {
  const { periodes } = simPeriodes(base.bien, base.sim, base.hyp);
  periodes.forEach((p) => proche(p.donnees.loyers_hc, 650 * 12 * Math.pow(1.015, p.annee - 1) * 0.95, `loyers An.${p.annee}`));
  const sansReval = simPeriodes(base.bien, { ...base.sim, revalorisation_loyer: 0 }, base.hyp).periodes;
  for (const p of sansReval) assert.strictEqual(p.donnees.loyers_hc, sansReval[0].donnees.loyers_hc);
});

test("propagation — facteur COMMUN : chaque poste = montant initial × (1 + revalorisation_loyer)^(N−1), exactement le coefficient des loyers ; indépendant de charges_pct_loyers", () => {
  for (const reval of [0, 1.5, 2]) {
    const { periodes } = simPeriodes(base.bien, { ...base.sim, ...detail(), revalorisation_loyer: reval, duree_projection: 12 }, base.hyp);
    for (const p of periodes) {
      const coef = Math.pow(1 + reval / 100, p.annee - 1);
      for (const poste of POSTES_5) proche(p.donnees[poste], Number(INIT[poste]) * coef, `${poste} An.${p.annee} reval=${reval}`);
    }
    const [p1, pN] = [periodes[0], periodes[periodes.length - 1]];
    for (const poste of POSTES_5) proche(pN.donnees[poste] / p1.donnees[poste], pN.donnees.loyers_hc / p1.donnees.loyers_hc, `rapport N/1 ${poste} = rapport des loyers`);
  }
  // charges_pct_loyers est IGNORÉ pour un scénario détaillé : mêmes résultats quel que soit son niveau
  const a = simPeriodes(base.bien, { ...base.sim, ...detail(), charges_pct_loyers: 0 }, base.hyp).results;
  const b = simPeriodes(base.bien, { ...base.sim, ...detail(), charges_pct_loyers: 80 }, base.hyp).results;
  assert.deepEqual(a, b);
});

test("propagation — aucun facteur indépendant par poste : le Scénario n'a que cinq montants initiaux (aucun taux d'évolution), le moteur ne lit que ces cinq clés, charges_pct_loyers (compatibilité) et travaux_annuels", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const strip = (f) => readFileSync(join(dir, "..", "..", f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  // Sprint 25 — ADAPTATION JUSTIFIÉE : la règle du Sprint 14 interdisait tout taux « revalorisation_charges ». Le fondateur a décidé au Sprint 25 d'ajouter
  // UN taux global de revalorisation des charges (indépendant du loyer), identique pour tous les postes. L'interdiction des taux PAR POSTE est conservée.
  const scenario = strip("domain/scenario.js"), moteur = strip("engine/computeSimulation.js");
  for (const interdit of [/inflation/i, /evolution_charges|evolutionCharges/i, /taux_(pno|gli|copro|gestion|taxe)/i, /(copro|pno|gerance|gli|taxeFonciere)\w*(Taux|Pct|Evolution)/i]) {
    assert.doesNotMatch(scenario, interdit, `scenario.js ${interdit}`);
    assert.doesNotMatch(moteur, interdit, `computeSimulation.js ${interdit}`);
  }
  assert.deepEqual([...scenario.matchAll(/(\w+Initiales?)\b/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).sort(), ["chargesCoproInitiales", "gliInitiales", "honorairesGeranceInitiales", "assurancePnoInitiale", "taxeFonciereInitiale"].sort());
  const cles = [...moteur.matchAll(/"([a-z_]+_initiales?)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(cles)].sort(), ["assurance_pno_initiale", "charges_copro_initiales", "gli_initiales", "honoraires_gerance_initiales", "taxe_fonciere_initiale"]);
  const lus = [...moteur.matchAll(/simHyp\.([a-z_0-9]+)/g)].map((m) => m[1]).filter((k) => /charge|travaux/.test(k));
  assert.deepEqual([...new Set(lus)].sort(), ["charges_mensuelles", "charges_pct_loyers", "revalorisation_charges", "travaux_annuels"]); // Sprint 25 : revalorisation_charges = UN taux global des charges (pas un facteur par poste). Sprint 24C : charges_mensuelles = part « charges » du loyer CC (revenus), pas un facteur de charges
});

test("pas de double comptage — charges_exploit = charges courantes + travaux (une seule fois) ; en scénario détaillé charges courantes = somme des cinq postes", () => {
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    const { results } = simPeriodes(c.bien, c.sim, c.hyp);
    const travaux = Number(String(c.sim.travaux_annuels ?? "").replace(",", ".")) || 0;
    for (const r of results.slice(1)) proche(r.charges_courantes + travaux, r.charges_exploit, `${nom} An.${r.annee} (fallback legacy)`);
  }
  const { results, periodes } = simPeriodes(base.bien, { ...base.sim, ...detail() }, base.hyp);
  for (const p of periodes) {
    const somme = POSTES_5.reduce((t, k) => t + p.donnees[k], 0);
    proche(somme, results[p.annee].charges_courantes, `somme des cinq postes An.${p.annee}`);
    proche(somme + Number(p.donnees.travaux), results[p.annee].charges_exploit, `charges_exploit An.${p.annee}`);
  }
});

test("postes individuels — scénario détaillé : valeurs exactes ; poste non renseigné (\"\") ABSENT de la Periode (jamais 0) ; ancien scénario : aucun poste ; non modélisés toujours absents", () => {
  const { periodes } = simPeriodes(base.bien, { ...base.sim, ...detail({ gli_initiales: "", taxe_fonciere_initiale: "0" }) }, base.hyp);
  for (const p of periodes) {
    assert.ok(!("gli" in p.donnees), "GLI non renseignée : absente, pas 0");
    assert.strictEqual(p.donnees.taxe_fonciere, 0, "0 saisi : valeur réelle conservée");
    assert.strictEqual(p.donnees.charges_copro, 1000 * Math.pow(1.015, p.annee - 1));
  }
  for (const p of simPeriodes(base.bien, base.sim, base.hyp).periodes) for (const champ of POSTES_5) assert.ok(!(champ in p.donnees), `${champ} : ancien scénario`);
  for (const p of simPeriodes(base.bien, { ...base.sim, ...detail() }, base.hyp).periodes) for (const champ of ["charges_encaissees", "autres_produits"]) assert.ok(!(champ in p.donnees), champ);
  for (const c of POSTES_5) assert.equal(MATRICE_CONVERGENCE_PROJECTION[c].statut, "DISPONIBLE_DIRECT");
});

test("travaux : valeur saisie reportée telle quelle, y compris vide (\"\") ; absente si le scénario n'a pas la clé", () => {
  assert.strictEqual(simPeriodes(base.bien, { ...base.sim, travaux_annuels: "1250" }, base.hyp).periodes[2].donnees.travaux, "1250");
  assert.strictEqual(simPeriodes(base.bien, { ...base.sim, travaux_annuels: "" }, base.hyp).periodes[0].donnees.travaux, "");
  const { sim: _, ...rien } = base;
  assert.ok(!("travaux" in simPeriodes(base.bien, {}, base.hyp).periodes[0].donnees));
});

// Sprint 24C : charges_encaissees n'est plus un pur remplissage dès que charges_mensuelles est saisie (loyer CC = base des revenus). Le test
// historique ci-dessous reste valable sans charges mensuelles ; le comportement avec charges mensuelles est couvert par sprint24c.test.js.
test("charges_encaissees / autres_produits : valeur de remplissage du moteur, sans effet sur les produits (produits = loyers effectifs)", () => {
  for (const c of Object.values(CAS_PROJECTION)) {
    for (const r of computeSimulation(c.bien, c.sim, c.hyp).slice(1)) {
      assert.strictEqual(r.charges_encaissees, 0);
      assert.strictEqual(r.autres_produits, 0);
      assert.strictEqual(r.produits, r.loyers_hc);
    }
  }
});

// ─── Scénarios : sans scénario, complet, minimal, plusieurs prêts, incomplet ──
test("dataset — Projection sans scénario explicite, minimale, incomplète, plusieurs prêts, valeurs particulières : Periode[] cohérent et non muté", () => {
  for (const nom of ["sans_scenario", "duree1", "loyer_vide", "deux_prets", "sans_pret_repli", "charges0_travaux_vide", "vacance0_revalo0", "bien_vide"]) {
    const c = CAS_PROJECTION[nom];
    const results = computeSimulation(c.bien, c.sim, c.hyp);
    const avant = JSON.stringify(results), avantSim = JSON.stringify(c.sim);
    gele(results);
    const periodes = projectionResultsToPeriodes(results, gele(JSON.parse(avantSim)));
    assert.equal(periodes.length, results.length - 1, nom);
    assert.equal(JSON.stringify(results), avant);
    periodes.forEach((p) => { assert.ok(!("charges_courantes_agregees" in p.donnees), `${nom} An.${p.annee}`); for (const poste of POSTES_5) assert.ok(!(poste in p.donnees), `${nom} ${poste}`); });
  }
});

// ─── Intégration ────────────────────────────────────────────────────────────
const legacy = (c, mode = "simulation") => ({ id: "n7", mode, bien: c.bien, annees: {}, hypotheses: c.hyp, simHypotheses: c.sim });

test("recalculateEtude — periodesProjetees sans agrégat (cinq postes si scénario détaillé) ; results/anomalies = référence ; rétrospectif : periodesProjetees = null", () => {
  for (const nom of ["base", "deux_prets", "duree1", "sans_pret_repli"]) {
    const c = CAS_PROJECTION[nom];
    const out = recalculateEtude(loadEtudeFromLegacy(legacy(c)));
    const results = computeSimulation(c.bien, c.sim, c.hyp);
    assert.deepEqual(out.results, results, nom);
    assert.deepEqual(out.periodesProjetees, projectionResultsToPeriodes(results, c.sim), nom);
    assert.ok(out.periodesProjetees.every((p) => !("charges_courantes_agregees" in p.donnees)));
  }
  const det = { ...CAS_PROJECTION.base, sim: { ...CAS_PROJECTION.base.sim, ...detail() } };
  const outDet = recalculateEtude(loadEtudeFromLegacy(legacy(det)));
  assert.ok(outDet.periodesProjetees.every((p) => POSTES_5.every((k) => typeof p.donnees[k] === "number")));
  assert.deepEqual(outDet.periodesProjetees, projectionResultsToPeriodes(computeSimulation(det.bien, det.sim, det.hyp), det.sim));
  const retro = recalculateEtude(loadEtudeFromLegacy({ id: "r", mode: "analyse", bien: base.bien, hypotheses: base.hyp, annees: { 1: { loyers_hc: "9000" } } }));
  assert.equal(retro.periodesProjetees, null);
});

// ─── D. Architecture ────────────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const code = (f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? (e === "__tests__" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : []; });

test("architecture — Domain ↛ Engine ; moteur/Domain/Application sans React, stockage, Supabase, Suite ; pas de toLegacyEntry dans le calcul", () => {
  for (const f of fichiers(join(racine, "domain"))) assert.doesNotMatch(code(f), /from\s+["'][^"']*engine\//, f);
  for (const d of ["engine", "domain", "application"]) {
    for (const f of fichiers(join(racine, d))) {
      const c = code(f);
      assert.doesNotMatch(c, /from\s+["']react["']/, f);
      assert.doesNotMatch(c, /supabase/i, f);
      assert.doesNotMatch(c, /yourstone[-_ ]?suite/i, f);
      if (d !== "application" || !/(storage|repositor)/i.test(f)) assert.doesNotMatch(c, /localStorage|sessionStorage/, f);
    }
  }
  assert.doesNotMatch(code(join(racine, "application", "recalculateEtude.js")), /toLegacyEntry|\blegacy\b/);
  assert.doesNotMatch(code(join(racine, "application", "projectionPeriodes.js")), /\blegacy\b|engine\/|react/i);
});
