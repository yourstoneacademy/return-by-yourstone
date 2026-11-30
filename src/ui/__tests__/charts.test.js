// ─── TEST · composants extraits (charts.jsx) ────────────────────────────────
// Sprint R-002.L, Objectif 17.C — "composant extrait". Pas d'infrastructure
// de rendu React/DOM dans ce projet (aucun jsdom/testing-library installé,
// cohérent avec l'approche du projet jusqu'ici : tester la logique pure).
// Un composant fonctionnel React EST une fonction JS ordinaire : l'appeler
// directement avec des props retourne l'arbre d'éléments (ou null), sans
// nécessiter de moteur de rendu — suffisant pour vérifier le comportement
// documenté (ex. "pas de données valides -> ne rien rendre") sans dépendre
// du DOM.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";

// Node ne transpile pas le JSX nativement (contrairement à Vite en
// développement/build). charts.jsx est un composant React, pas un module
// de test — on le transpile ici avec esbuild (déjà présent comme
// dépendance de Vite, aucune dépendance de test ajoutée) vers un fichier
// temporaire RÉEL dans le même dossier que tokens.js (pour que l'import
// relatif "./tokens.js" continue de se résoudre normalement), supprimé en
// fin de suite.
const __dirname = dirname(fileURLToPath(import.meta.url));
const uiDir = join(__dirname, "..");
const chartsSource = readFileSync(join(uiDir, "charts.jsx"), "utf8");
const { code } = esbuild.transformSync(chartsSource, { loader: "jsx", format: "esm", jsx: "automatic" });
const compiledPath = join(uiDir, "__charts.compiled.test-tmp.mjs");
writeFileSync(compiledPath, code);

const { ChartLine, ChartBar, ChartCombo } = await import(pathToFileURL(compiledPath).href);

test.after(() => { rmSync(compiledPath, { force: true }); });

const yFormat = (v) => `${v} €`;
const validSeries = [{ label: "Loyers", color: "#284EAF", values: [{ x: 0, y: 100 }, { x: 1, y: 120 }, { x: 2, y: 140 }] }];

test("ChartLine — exportée en tant que fonction", () => {
  assert.equal(typeof ChartLine, "function");
});

test("ChartBar — exportée en tant que fonction", () => {
  assert.equal(typeof ChartBar, "function");
});

test("ChartCombo — exportée en tant que fonction", () => {
  assert.equal(typeof ChartCombo, "function");
});

test("ChartLine — retourne null quand aucune donnée valide (comportement documenté préservé)", () => {
  const result = ChartLine({ series: [{ label: "X", color: "#000", values: [] }], yFormat });
  assert.equal(result, null);
});

test("ChartLine — retourne un élément (non null) avec des données valides", () => {
  const result = ChartLine({ series: validSeries, title: "Test", yLabel: "€", yFormat });
  assert.notEqual(result, null);
  assert.equal(typeof result, "object");
});

test("ChartLine — ne lève pas avec des options optionnelles (annotations, hLines, markers)", () => {
  assert.doesNotThrow(() => ChartLine({
    series: validSeries, yMin: 0, yMax: 200, height: 250, yFormat,
    annotations: [{ x: 1, label: "Achat", color: "#FF1949" }],
    hLines: [{ y: 100, label: "Seuil", color: "#CDA34F", dashed: true }],
    markers: [{ x: 2, y: 140, label: "Pic", color: "#16A34A" }],
  }));
});

test("ChartBar — retourne null quand aucune donnée valide", () => {
  const result = ChartBar({ series: [{ label: "X", color: "#000", values: [] }], yFormat });
  assert.equal(result, null);
});

test("ChartBar — retourne un élément (non null) avec des données valides", () => {
  const result = ChartBar({ series: validSeries, title: "Test", yFormat });
  assert.notEqual(result, null);
});

test("ChartCombo — retourne null quand aucune donnée valide", () => {
  const result = ChartCombo({ barSeries: [{ label: "X", color: "#000", values: [] }], lineSeries: [], yFormat });
  assert.equal(result, null);
});

test("ChartCombo — retourne un élément (non null) avec des données valides", () => {
  const result = ChartCombo({
    barSeries: [{ label: "CAF", color: "#284EAF", values: [{ x: 0, y: 5000 }, { x: 1, y: 5500 }] }],
    lineSeries: [{ label: "Cumul", color: "#FF1949", values: [{ x: 0, y: 5000 }, { x: 1, y: 10500 }] }],
    title: "Test combo", yFormat,
  });
  assert.notEqual(result, null);
});

test("aucune régression fonctionnelle : formatage yFormat personnalisé pris en compte sans lever", () => {
  assert.doesNotThrow(() => ChartLine({ series: validSeries, yFormat: (v) => `${v} €` }));
});
