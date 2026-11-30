import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { projectionResultsToPeriodes, MATRICE_CONVERGENCE_PROJECTION, STATUT_CONVERGENCE } from "../projectionPeriodes.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { loadEtudeFromLegacy, toLegacyEntry } from "../loadEtude.js";
import { computeSimulation, computeAllYears, detectAnomalies } from "../../engine/index.js";
import { createPeriode } from "../../domain/periode.js";
import { CHAMPS_ANNUELS } from "../../domain/index.js";

// R-002.N6 — Projection → Periode[] et matrice de convergence des 14 champs.

// Sprint 14 : scénario DÉTAILLÉ — cinq montants initiaux (€/an, année 1). `sim()` reste un scénario d'ancien
// modèle (sans ces hypothèses) : il sert de fallback legacy.
const POSTES_5 = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];
const detail = (o = {}) => ({ charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "250", taxe_fonciere_initiale: "900", ...o });
const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };

const bien = {
  nom: "Blagnac", prix_achat: "160000", frais_notaire: "12800", travaux_acquisition: "0",
  valeur_venale_acquisition: "165000", annee_achat: "2026", annee_exploitation: "2026", duree_amortissement: 25,
  prets: [{ montant_emprunt: "160000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" }],
};
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const sim = (o = {}) => ({ duree_projection: 8, loyer_initial: "650", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "", ...o });

const SOURCES = { charges_copro: "charges_copro", assurance_pno: "assurance_pno", honoraires_gerance: "honoraires_gerance", gli: "gli", taxe_fonciere: "taxe_fonciere", loyers_hc: "loyers_hc", dotation_amortissement: "dotation_amort", interets_emprunt: "interets", adi: "adi", capital_rembourse: "capital_rembourse", is: "is" };
const parStatut = (s) => CHAMPS_ANNUELS.filter((c) => MATRICE_CONVERGENCE_PROJECTION[c].statut === s);

// ─── Matrice de convergence ─────────────────────────────────────────────────
test("matrice — couvre exactement les 14 champs rétrospectifs, 4 statuts autorisés, source / année 1 / années suivantes / justification", () => {
  assert.deepEqual(Object.keys(MATRICE_CONVERGENCE_PROJECTION), [...CHAMPS_ANNUELS]);
  const autorises = new Set(Object.values(STATUT_CONVERGENCE));
  assert.equal(autorises.size, 4);
  for (const [champ, m] of Object.entries(MATRICE_CONVERGENCE_PROJECTION)) {
    assert.ok(autorises.has(m.statut), `statut hors catégories : ${champ}`);
    for (const k of ["annee1", "anneesSuivantes", "justification"]) assert.ok(typeof m[k] === "string" && m[k].length > 5, `${k} manquant : ${champ}`);
    if (m.statut === STATUT_CONVERGENCE.ABSENT) assert.equal(m.source, null, champ);
    else assert.ok(m.source, `source manquante : ${champ}`);
  }
  assert.ok(Object.isFrozen(MATRICE_CONVERGENCE_PROJECTION));
});

test("matrice — réponse objective (Sprint 14) : 11 DIRECT (dont les 5 postes de charges), 1 DERIVE, 0 AGREGE, 2 ABSENT", () => {
  assert.deepEqual(parStatut("DISPONIBLE_DIRECT"), ["loyers_hc", "charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement", "interets_emprunt", "adi", "capital_rembourse", "is"]);
  assert.deepEqual(parStatut("DISPONIBLE_DERIVE_EXPLICITEMENT"), ["travaux"]);
  assert.deepEqual(parStatut("AGREGE_DANS_MECANISME_EXISTANT"), [], "plus aucun poste agrégé non ventilé");
  assert.deepEqual(parStatut("ABSENT_DU_MODELE_PROJECTION"), ["charges_encaissees", "autres_produits"]);
});

test("matrice DIRECT — chaque champ source existe réellement dans les lignes de résultat de computeSimulation (a ≥ 1), scénario détaillé", () => {
  const results = computeSimulation(bien, sim(detail()), hyp);
  for (const champ of parStatut("DISPONIBLE_DIRECT")) {
    const src = MATRICE_CONVERGENCE_PROJECTION[champ].source.replace("results[a].", "");
    assert.equal(src, SOURCES[champ]);
    for (const row of results.slice(1)) assert.ok(Object.prototype.hasOwnProperty.call(row, src) && row[src] !== undefined, `${src} absent de la ligne An.${row.annee}`);
  }
});

test("matrice DERIVE (travaux) — démonstration : charges_exploit = charges courantes + travaux_annuels, travaux constant", () => {
  for (const [pct, trav] of [[30, "300"], [10, "1250"], [0, "0"]]) {
    const results = computeSimulation(bien, sim({ charges_pct_loyers: pct, travaux_annuels: trav }), hyp);
    for (const r of results.slice(1)) {
      assert.ok(Math.abs(r.charges_exploit - (r.loyers_hc * pct / 100 + Number(trav))) < 1e-9, `An.${r.annee}`);
    }
  }
});

test("matrice ABSENT — charges_encaissees / autres_produits : constantes 0 du moteur, insensibles à toute hypothèse (placeholder, pas une projection)", () => {
  const variantes = [sim(), sim({ loyer_initial: "3000", charges_pct_loyers: 80, travaux_annuels: "5000", taux_vacance: 0 }), sim({ duree_projection: 3, loyer_initial: "" })];
  for (const s of variantes) {
    for (const r of computeSimulation(bien, s, hyp).slice(1)) {
      assert.strictEqual(r.charges_encaissees, 0);
      assert.strictEqual(r.autres_produits, 0);
    }
  }
});

test("matrice DIRECT des 5 postes — scénario détaillé : chaque poste est produit individuellement par le moteur (source results[a].<poste>) ; ancien scénario : aucun poste, aucune valeur inventée", () => {
  for (const p of POSTES_5) assert.equal(MATRICE_CONVERGENCE_PROJECTION[p].source, `results[a].${p}`);
  for (const row of computeSimulation(bien, sim({ ...detail() }), hyp).slice(1)) for (const p of POSTES_5) assert.ok(p in row, `${p} dans la ligne An.${row.annee}`);
  for (const row of computeSimulation(bien, sim(), hyp)) for (const p of POSTES_5) assert.ok(!(p in row), `${p} ne doit pas exister dans un ancien scénario (An.${row.annee})`);
});

// ─── Adaptateur ─────────────────────────────────────────────────────────────
test("Projection multi-années → Periode[] : une Periode par année d'exploitation, ordre et année conservés", () => {
  const results = computeSimulation(bien, sim({ duree_projection: 8 }), hyp);
  const periodes = projectionResultsToPeriodes(results, sim());
  assert.equal(periodes.length, 8);
  assert.deepEqual(periodes.map((p) => p.annee), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const p of periodes) {
    assert.deepEqual(Object.keys(p).sort(), ["annee", "donnees"]);
    assert.deepEqual(createPeriode(p), p, "compatible avec le contrat Periode (createPeriode idempotent)");
  }
});

test("conservation exacte des valeurs disponibles (DIRECT + DERIVE), et seulement elles — scénario détaillé : 12 clés, jamais d'agrégat", () => {
  const s = sim({ travaux_annuels: "300", ...detail() });
  const results = computeSimulation(bien, s, hyp);
  const periodes = projectionResultsToPeriodes(results, s);
  periodes.forEach((p, i) => {
    const row = results[i + 1];
    for (const [champ, src] of Object.entries(SOURCES)) assert.strictEqual(p.donnees[champ], row[src], `${champ} An.${p.annee}`);
    for (const poste of POSTES_5) assert.strictEqual(p.donnees[poste], row[poste], `${poste} An.${p.annee}`);
    assert.strictEqual(p.donnees.travaux, "300");
    assert.ok(!("charges_courantes_agregees" in p.donnees), "l'agrégat n'est plus reporté dans les Periode");
    assert.deepEqual(Object.keys(p.donnees).sort(), [...parStatut("DISPONIBLE_DIRECT"), "travaux"].sort());
  });
});

test("ancien scénario (fallback legacy) : 6 clés directes + travaux, ni les 5 postes ni l'agrégat — rien n'est inventé", () => {
  const results = computeSimulation(bien, sim(), hyp);
  for (const p of projectionResultsToPeriodes(results, sim())) {
    assert.deepEqual(Object.keys(p.donnees).sort(), ["adi", "capital_rembourse", "dotation_amortissement", "interets_emprunt", "is", "loyers_hc", "travaux"]);
  }
});

test("champs absents du modèle NON remplis : aucune clé créée (ni 0, ni \"\", ni undefined)", () => {
  const results = computeSimulation(bien, sim(detail()), hyp);
  for (const p of projectionResultsToPeriodes(results, sim(detail()))) {
    for (const champ of [...parStatut("ABSENT_DU_MODELE_PROJECTION"), "charges_courantes_agregees"]) {
      assert.ok(!(champ in p.donnees), `${champ} ne doit pas exister (An.${p.annee})`);
    }
  }
});

test("An.0 traité explicitement : exclu de Periode[] (investissement, pas une année d'exploitation) et conservé intact dans results", () => {
  const results = computeSimulation(bien, sim(), hyp);
  assert.equal(results[0].annee, 0);
  assert.ok(results[0].capital_rembourse > 0, "An.0 porte le capital emprunté : l'inclure fausserait capital_rembourse");
  const avant = JSON.stringify(results);
  const periodes = projectionResultsToPeriodes(results, sim());
  assert.ok(!periodes.some((p) => p.annee === 0));
  assert.equal(JSON.stringify(results), avant);
  assert.equal(results.length, periodes.length + 1);
});

test("aucune mutation : results et simHypotheses profondément gelés, objets produits neufs", () => {
  const s = sim();
  const results = computeSimulation(bien, s, hyp);
  const copie = JSON.stringify(results);
  gele(results); gele(s);
  const a = projectionResultsToPeriodes(results, s);
  const b = projectionResultsToPeriodes(results, s);
  assert.deepEqual(a, b);
  assert.notEqual(a[0], b[0]);
  assert.notEqual(a[0].donnees, b[0].donnees);
  assert.equal(JSON.stringify(results), copie);
});

test("valeurs particulières (0, \"0\", \"\", undefined, null) reportées exactement ; clé absente ≠ clé undefined", () => {
  const results = [
    { annee: 0, adi: 99 },
    { annee: 1, loyers_hc: 0, dotation_amort: "0", interets: "", adi: undefined, capital_rembourse: null, is: 0 },
    { annee: 2, loyers_hc: "" }, // autres clés absentes
  ];
  const [p1, p2] = projectionResultsToPeriodes(results, { travaux_annuels: "" });
  assert.strictEqual(p1.donnees.loyers_hc, 0);
  assert.strictEqual(p1.donnees.dotation_amortissement, "0");
  assert.strictEqual(p1.donnees.interets_emprunt, "");
  assert.ok("adi" in p1.donnees && p1.donnees.adi === undefined);
  assert.strictEqual(p1.donnees.capital_rembourse, null);
  assert.strictEqual(p1.donnees.is, 0);
  assert.strictEqual(p1.donnees.travaux, "");
  assert.deepEqual(Object.keys(p2.donnees).sort(), ["loyers_hc", "travaux"]);
  const [pc] = projectionResultsToPeriodes([{ annee: 1, charges_courantes: 0 }]);
  assert.ok(!("charges_courantes_agregees" in pc.donnees), "charges_courantes de la ligne de résultat n'est plus reporté comme agrégat");
  assert.deepEqual(pc.donnees, {});
  assert.ok(!("adi" in p2.donnees) && !("is" in p2.donnees));
});

test("entrées dégénérées : results absent / vide / sans An.0 ; simHypotheses absent → pas de clé travaux", () => {
  assert.deepEqual(projectionResultsToPeriodes(undefined), []);
  assert.deepEqual(projectionResultsToPeriodes(null), []);
  assert.deepEqual(projectionResultsToPeriodes([]), []);
  assert.deepEqual(projectionResultsToPeriodes([{ annee: 0 }]), []);
  const p = projectionResultsToPeriodes([{ annee: 3, is: 5 }]);
  assert.deepEqual(p, [{ annee: 3, donnees: { is: 5 } }]);
  assert.deepEqual(projectionResultsToPeriodes([{ annee: 1, is: 5 }], {})[0].donnees, { is: 5 });
});

test("durée de Projection minimale (1 an) → 1 Periode ; durée par défaut du moteur (20) respectée", () => {
  const un = projectionResultsToPeriodes(computeSimulation(bien, sim({ duree_projection: 1 }), hyp), sim());
  assert.deepEqual(un.map((p) => p.annee), [1]);
  const defaut = projectionResultsToPeriodes(computeSimulation(bien, sim({ duree_projection: "" }), hyp), sim());
  assert.equal(defaut.length, 20);
});

// ─── Intégration recalculateEtude ───────────────────────────────────────────
const legacyProjection = { id: "p", mode: "simulation", bien, annees: {}, hypotheses: hyp, simHypotheses: sim() };
const legacyRetro = { id: "r", mode: "analyse", bien, hypotheses: hyp, annees: { 1: { loyers_hc: "9600", is: "" }, 3: { loyers_hc: "9800", is: undefined } } };

test("recalculateEtude (projection) expose periodesProjetees = conversion de results ; results/anomalies inchangés", () => {
  const etude = loadEtudeFromLegacy(legacyProjection);
  const out = recalculateEtude(etude);
  const legacy = toLegacyEntry(etude); // référence « avant »
  const resultsAvant = computeSimulation(legacy.bien, legacy.simHypotheses, legacy.hypotheses);
  assert.deepEqual(out.results, resultsAvant);
  assert.deepEqual(out.anomalies, detectAnomalies(legacy.bien, legacy.annees, legacy.hypotheses, resultsAvant));
  assert.deepEqual(out.periodesProjetees, projectionResultsToPeriodes(resultsAvant, legacy.simHypotheses));
  assert.equal(out.periodesProjetees.length, 8);
  assert.deepEqual(out.periodesProjetees.map((p) => p.annee), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("recalculateEtude (projection sans scénario) : défauts moteur, Periode[] sans clé travaux", () => {
  const etude = { ...loadEtudeFromLegacy(legacyProjection), scenario: null };
  const out = recalculateEtude(etude);
  assert.deepEqual(out.results, computeSimulation(bien, {}, hyp));
  assert.equal(out.periodesProjetees.length, 20);
  assert.ok(out.periodesProjetees.every((p) => !("travaux" in p.donnees)));
});

test("recalculateEtude (rétrospectif) : periodesProjetees = null, résultats/anomalies identiques à avant (non-régression)", () => {
  const etude = loadEtudeFromLegacy(legacyRetro);
  const out = recalculateEtude(etude);
  const legacy = toLegacyEntry(etude);
  const r = computeAllYears(legacy.bien, legacy.annees, legacy.hypotheses);
  assert.equal(out.periodesProjetees, null);
  assert.deepEqual(out.results, r);
  assert.deepEqual(out.anomalies, detectAnomalies(legacy.bien, legacy.annees, legacy.hypotheses, r));
  assert.deepEqual(out.results.map((x) => x.annee), [0, 1, 3]);
});

test("recalculateEtude — l'Étude n'est pas mutée (Étude gelée, projection et rétrospectif)", () => {
  for (const entry of [legacyProjection, legacyRetro]) {
    const etude = gele(loadEtudeFromLegacy(entry));
    assert.doesNotThrow(() => recalculateEtude(etude));
  }
});

// ─── Architecture ───────────────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
function fichiers(dir) {
  return readdirSync(dir).flatMap((e) => {
    const f = join(dir, e);
    return statSync(f).isDirectory() ? (e === "__tests__" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : [];
  });
}

test("architecture — projectionPeriodes.js : pur, sans moteur, sans legacy, sans React/stockage/Suite", () => {
  const code = sansCommentaires(readFileSync(join(racine, "application", "projectionPeriodes.js"), "utf8"));
  for (const interdit of [/engine\//, /toLegacyEntry/, /loadEtude/, /legacy/i, /react/i, /localStorage|sessionStorage/, /supabase/i, /\bdocument\.|\bwindow\./]) {
    assert.doesNotMatch(code, interdit, String(interdit));
  }
});

test("architecture — le Domain n'importe pas le moteur (Domain ↛ Engine) et recalculateEtude n'utilise ni toLegacyEntry ni legacy", () => {
  for (const f of fichiers(join(racine, "domain"))) {
    assert.doesNotMatch(sansCommentaires(readFileSync(f, "utf8")), /from\s+["'][^"']*engine\//, f);
  }
  const rec = sansCommentaires(readFileSync(join(racine, "application", "recalculateEtude.js"), "utf8"));
  assert.doesNotMatch(rec, /toLegacyEntry|\blegacy\b/);
});
