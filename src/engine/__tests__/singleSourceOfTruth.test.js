// ─── TEST · source de vérité unique du Financial Engine ────────────────────
// Sprint R-002.L — remplace l'ancien nonRegression.test.js de R-002.B.
//
// Contexte : jusqu'à R-002.K, Return-v3_57.jsx conservait SES PROPRES copies
// de parseNum/calcTRI/buildAmortissement/computeAllYears/computeSimulation/
// detectAnomalies, en plus des versions déjà extraites vers src/engine en
// R-002.B — une dette de duplication, pas une divergence : le test de
// non-régression de R-002.B (vm + comptage d'accolades) avait confirmé à
// chaque sprint que les deux copies produisaient des résultats identiques.
// Cette confirmation a été refaite une dernière fois juste avant la
// consolidation R-002.L (10/10, voir rapport de sprint) avant suppression
// des copies locales.
//
// Ce fichier teste maintenant l'invariant inverse et définitif : il ne doit
// plus y avoir DEUX implémentations à comparer — Return-v3_57.jsx importe
// désormais src/engine directement, sans aucune redéfinition locale.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseNum, calcTRI, buildAmortissement, computeAllYears, computeSimulation, detectAnomalies } from "../index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const monolithPath = join(__dirname, "..", "..", "Return-v3_57.jsx");
const source = readFileSync(monolithPath, "utf8");

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const codeOnly = stripComments(source);

test("Return-v3_57.jsx ne redéfinit plus localement les fonctions du Financial Engine (source de vérité unique)", () => {
  const forbiddenDefinitions = [
    /function\s+calcTRI\s*\(/,
    /function\s+buildAmortissement\s*\(/,
    /function\s+computeAllYears\s*\(/,
    /function\s+computeSimulation\s*\(/,
    /function\s+detectAnomalies\s*\(/,
    /const\s+parseNum\s*=/,
  ];
  const offenses = forbiddenDefinitions.filter((re) => re.test(codeOnly));
  assert.deepEqual(offenses.map(String), [], "aucune redéfinition locale ne doit subsister");
});

test("Return-v3_57.jsx importe bien les 6 fonctions depuis ./engine/index.js", () => {
  assert.match(source, /from\s+["']\.\/engine\/index\.js["']/);
  const importLine = source.split("\n").find((l) => l.includes("./engine/index.js"));
  for (const name of ["parseNum", "calcTRI", "buildAmortissement", "computeAllYears", "computeSimulation", "detectAnomalies"]) {
    assert.ok(importLine.includes(name), `l'import doit inclure ${name}`);
  }
});

// Vérifie que les fonctions réellement exportées par src/engine (celles que
// le monolithe importe désormais) se comportent correctement sur des cas
// représentatifs des points d'appel réels du monolithe (quickKpis,
// VueComparaison, le calcul principal de App()) — pas une redite des tests
// unitaires détaillés déjà présents dans engine/__tests__/*, seulement une
// preuve d'intégration que le chemin consolidé fonctionne de bout en bout.

const bienRetro = {
  nom: "T3 Toulouse", prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
  valeur_venale_acquisition: "190000", duree_amortissement: 25,
  annee_achat: "2022", annee_exploitation: "2022",
  prets: [{ montant_emprunt: "150000", taux_emprunt: "3.5", duree_emprunt: "20", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" }],
};
const anneesRetro = { 1: { loyers_hc: "9600", interets_emprunt: "5100", dotation_amortissement: "5200" } };
const hypotheses = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };

test("intégration — computeAllYears (chemin quickKpis / VueComparaison / résultat principal App()) fonctionne via l'import consolidé", () => {
  const results = computeAllYears(bienRetro, anneesRetro, hypotheses);
  assert.ok(results.length >= 2);
  assert.equal(results[0].annee, 0);
  assert.equal(results[1].annee, 1);
});

test("intégration — computeSimulation fonctionne via l'import consolidé", () => {
  const simHyp = { duree_projection: 10, loyer_initial: "650", revalorisation_loyer: 1.2, taux_vacance: 4, charges_pct_loyers: 28, travaux_annuels: "300" };
  const results = computeSimulation(bienRetro, simHyp, hypotheses);
  assert.equal(results.length, 11);
});

test("intégration — detectAnomalies fonctionne via l'import consolidé", () => {
  const results = computeAllYears(bienRetro, anneesRetro, hypotheses);
  const anomalies = detectAnomalies(bienRetro, anneesRetro, hypotheses, results);
  assert.ok(Array.isArray(anomalies));
});

test("intégration — calcTRI/buildAmortissement/parseNum accessibles et fonctionnels", () => {
  assert.equal(parseNum("1 234,56"), 1234.56);
  assert.equal(buildAmortissement(0, 0.035, 20).length, 0);
  assert.equal(calcTRI([1000]), null);
});

test("déterminisme préservé après consolidation : mêmes entrées, mêmes résultats", () => {
  const r1 = computeAllYears(bienRetro, anneesRetro, hypotheses);
  const r2 = computeAllYears(bienRetro, anneesRetro, hypotheses);
  assert.deepEqual(r1, r2);
});
