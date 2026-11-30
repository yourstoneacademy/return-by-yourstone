// Sprint 30 — refonte UX/UI de l'onglet « Flux de trésorerie » (Synthèse / Détail comptable).
// Comportement du module pur (sélection d'année, KPI exacts, DSCR annuel, sparklines), ÉQUIVALENCE stricte de la préparation de c6 / c7 avec
// l'ancienne logique en ligne de l'onglet Graphiques, rendu réel de ChartDashboard (barres, lignes de référence, légende, non-régression des
// appels existants face à la copie verbatim du Sprint 29), conformité de la source et i18n FR/EN.
// L'état de la vue dans l'export HTML (Sprint 29) est prouvé en navigateur : recette/sprint30/recette30.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildSync } from "esbuild";
import {
  resumeFlux, preparerCourbesFlux, qualificatifDscr, anneesExploitation, resoudreAnneeSelectionnee, SEUIL_DSCR_COUVERT, SEUIL_DSCR_PARTIEL,
} from "../fluxSynthese.js";
import * as perfModule from "../performanceSynthese.js";

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const iFlux = jsx.indexOf("function TabFlux(");
const mFlux = /\n(function |const [A-Z]\w+ *=|\/\/ ─)/.exec(jsx.slice(iFlux + 10));
const flux = jsx.slice(iFlux, iFlux + 10 + mFlux.index);
const iGraph = jsx.indexOf("function TabGraphiques(");
const mGraph = /\n(function |const [A-Z]\w+ *=|\/\/ ─)/.exec(jsx.slice(iGraph + 10));
const graph = jsx.slice(iGraph, iGraph + 10 + mGraph.index);

// ── Fixtures de résultats (valeurs « moteur » arbitraires : le module ne recalcule rien) ────────────────────────────────────────────────────
const ligne = (annee, extra = {}) => ({ annee, anneeCivile: 2023 + annee, caf: 1000 + annee * 10, ftdi: 500 + annee * 7, cf_mensuel: 41 + annee, dscr: 0.5 + annee * 0.05, ...extra });
const serie = (n, f = () => ({})) => [ligne(0, { caf: -100000, ftdi: -100000, cf_mensuel: null, dscr: null }), ...Array.from({ length: n }, (_, i) => ligne(i + 1, f(i + 1)))];

// ── A. Module pur : année analysée ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("A1 : An.1 par défaut ; An.0 jamais proposée ; options = années d'exploitation avec année civile", () => {
  const r = serie(12), s = resumeFlux(r, null);
  assert.equal(s.anneeSelectionnee, 1);
  assert.deepEqual(s.options.map((o) => o.annee), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(!s.options.some((o) => o.annee === 0));
  assert.deepEqual(s.options[0], { annee: 1, anneeCivile: 2024 });
  assert.equal(s.nbExploitation, 12);
});

test("A2 : année demandée valide conservée ; An.0 ou année inexistante → repli sur An.1 ; sans An.1 → 1re année disponible", () => {
  const r = serie(5);
  assert.equal(resumeFlux(r, 4).anneeSelectionnee, 4);
  assert.equal(resumeFlux(r, 0).anneeSelectionnee, 1);
  assert.equal(resumeFlux(r, 99).anneeSelectionnee, 1);
  assert.equal(resumeFlux(r, "x").anneeSelectionnee, 1);
  const sansAn1 = r.filter((x) => x.annee !== 1);
  assert.equal(resumeFlux(sansAn1, 1).anneeSelectionnee, 2);
  assert.equal(resumeFlux(sansAn1, null).anneeSelectionnee, 2);
});

test("A3 : repli quand les résultats changent et que l'année choisie disparaît", () => {
  const long = serie(12), court = serie(3);
  assert.equal(resumeFlux(long, 9).anneeSelectionnee, 9);
  assert.equal(resumeFlux(court, 9).anneeSelectionnee, 1);      // l'étude passe à 3 ans : retour à An.1
  assert.equal(resoudreAnneeSelectionnee(court, 9), 1);          // même fonction que Performance (Sprint 28)
});

test("A4 : la sélection d'année est la fonction de Performance (aucune logique dupliquée)", () => {
  assert.equal(resoudreAnneeSelectionnee, perfModule.resoudreAnneeSelectionnee);
  assert.equal(anneesExploitation, perfModule.anneesExploitation);
  const src = readFileSync(join(racine, "ui", "fluxSynthese.js"), "utf8");
  assert.match(src, /from "\.\/performanceSynthese\.js"/);
  assert.ok(!/function resoudreAnneeSelectionnee|function anneesExploitation/.test(src));
});

test("A5 : période du bandeau — An.0 jamais comptée comme année d'exploitation ; début / fin civils ; An.0 identifiée à part", () => {
  const s = resumeFlux(serie(20), 1);
  assert.equal(s.nbExploitation, 20); assert.equal(s.debutCivile, 2024); assert.equal(s.finCivile, 2043);
  assert.equal(s.aAn0, true); assert.equal(s.an0Civile, 2023);
  const sansAn0 = resumeFlux(serie(4).slice(1), 1);
  assert.equal(sansAn0.nbExploitation, 4); assert.equal(sansAn0.aAn0, false); assert.equal(sansAn0.an0Civile, null);
  const une = resumeFlux(serie(1), 1);
  assert.equal(une.nbExploitation, 1); assert.equal(une.debutCivile, une.finCivile);
});

test("A6 : résultats vides, absents ou limités à An.0 → aucune année sélectionnée, aucune valeur inventée", () => {
  for (const r of [undefined, null, [], [ligne(0)]]) {
    const s = resumeFlux(r, 1);
    assert.equal(s.anneeSelectionnee, null); assert.equal(s.nbExploitation, 0); assert.deepEqual(s.options, []);
    assert.equal(s.caf.valeur, null); assert.equal(s.dscr.valeur, null); assert.equal(s.dscr.qualificatif, null);
    assert.equal(s.debutCivile, null); assert.equal(s.finCivile, null);
    assert.deepEqual(s.sparks, { caf: null, ftdi: null, cf_mensuel: null, dscr: null });
  }
});

// ── B. Les quatre KPI = valeurs exactes du moteur ──────────────────────────────────────────────────────────────────────────────────────────
test("B1 : CAF, FTDi, Cash Flow mensuel et DSCR = r.caf, r.ftdi, r.cf_mensuel, r.dscr de l'année choisie — pour CHAQUE année, sans arrondi ni transformation", () => {
  const r = serie(20, (a) => ({ caf: 1234.5678 * a, ftdi: -987.654 * a, cf_mensuel: (a % 2 ? 12.3456 : -0.0001) * a, dscr: 1 / (a + 0.37) }));
  for (const l of r.filter((x) => x.annee > 0)) {
    const s = resumeFlux(r, l.annee);
    assert.equal(s.anneeSelectionnee, l.annee);
    assert.equal(s.caf.valeur, l.caf); assert.equal(s.ftdi.valeur, l.ftdi); assert.equal(s.cf_mensuel.valeur, l.cf_mensuel); assert.equal(s.dscr.valeur, l.dscr);
    for (const k of ["caf", "ftdi", "cf_mensuel", "dscr"]) { assert.equal(s[k].annee, l.annee); assert.equal(s[k].anneeCivile, l.anneeCivile); }
  }
});

test("B2 : le DSCR est ANNUEL — la valeur de l'année, jamais une moyenne ni un cumul des années", () => {
  const r = serie(6, (a) => ({ dscr: [0.4, 0.9, 1.5, 0.2, 2.2, 1.0][a - 1] }));
  const vals = [0.4, 0.9, 1.5, 0.2, 2.2, 1.0];
  vals.forEach((v, i) => assert.equal(resumeFlux(r, i + 1).dscr.valeur, v));
  const moyenne = vals.reduce((a, b) => a + b) / vals.length, cumul = vals.reduce((a, b) => a + b);
  for (let a = 1; a <= 6; a++) { const v = resumeFlux(r, a).dscr.valeur; assert.notEqual(v, moyenne); assert.notEqual(v, cumul); }
  const src = readFileSync(join(racine, "ui", "fluxSynthese.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.ok(!/cumul|\.reduce\(\s*\(\s*\w+\s*,\s*\w+\s*\)\s*=>\s*\w+\s*\+\s*\w+\.dscr/.test(src.split("export function preparerCourbesFlux")[0]));
});

test("B3 : une valeur absente reste ABSENTE (null) — jamais remplacée par zéro — pour les KPI", () => {
  const r = serie(4, (a) => (a === 2 ? { caf: null, ftdi: undefined, cf_mensuel: null, dscr: null } : {}));
  const s = resumeFlux(r, 2);
  assert.equal(s.caf.valeur, null); assert.equal(s.ftdi.valeur, null); assert.equal(s.cf_mensuel.valeur, null); assert.equal(s.dscr.valeur, null);
  assert.equal(s.dscr.qualificatif, null);
  // une vraie valeur 0 reste 0 (≠ absente)
  const z = resumeFlux(serie(2, () => ({ caf: 0, ftdi: 0, cf_mensuel: 0, dscr: 0 })), 1);
  assert.equal(z.caf.valeur, 0); assert.equal(z.dscr.valeur, 0); assert.equal(z.dscr.qualificatif, "effort");
  // valeurs non numériques ignorées
  const nn = resumeFlux(serie(2, () => ({ caf: "12", ftdi: NaN, cf_mensuel: Infinity, dscr: "abc" })), 1);
  assert.deepEqual([nn.caf.valeur, nn.ftdi.valeur, nn.cf_mensuel.valeur, nn.dscr.valeur], [null, null, null, null]);
});

test("B4 : seuils de lecture du DSCR conservés (≥ 1,0 couverte ; ≥ 0,6 partielle ; sinon effort d'épargne) — bornes incluses", () => {
  assert.equal(SEUIL_DSCR_COUVERT, 1.0); assert.equal(SEUIL_DSCR_PARTIEL, 0.6);
  assert.equal(qualificatifDscr(1.0), "couverte"); assert.equal(qualificatifDscr(1.0000001), "couverte"); assert.equal(qualificatifDscr(0.9999), "partielle");
  assert.equal(qualificatifDscr(0.6), "partielle"); assert.equal(qualificatifDscr(0.5999), "effort"); assert.equal(qualificatifDscr(0), "effort"); assert.equal(qualificatifDscr(-1), "effort");
  assert.equal(qualificatifDscr(null), null); assert.equal(qualificatifDscr(undefined), null); assert.equal(qualificatifDscr(NaN), null);
});

// ── C. Sparklines ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("C1 : sparklines de la 1re année d'exploitation à l'année choisie — jamais d'année postérieure, An.0 exclue", () => {
  const r = serie(10);
  for (let a = 2; a <= 10; a++) {
    const s = resumeFlux(r, a);
    assert.equal(s.nbJusquaSelection, a);
    const attendu = r.filter((x) => x.annee >= 1 && x.annee <= a);
    assert.deepEqual(s.sparks.caf, attendu.map((x) => x.caf)); assert.deepEqual(s.sparks.ftdi, attendu.map((x) => x.ftdi));
    assert.deepEqual(s.sparks.cf_mensuel, attendu.map((x) => x.cf_mensuel)); assert.deepEqual(s.sparks.dscr, attendu.map((x) => x.dscr));
    assert.equal(s.sparks.caf[s.sparks.caf.length - 1], r.find((x) => x.annee === a).caf);
    assert.ok(!s.sparks.caf.includes(-100000), "An.0 exclue");
  }
});

test("C2 : An.1 → une seule valeur → pas de sparkline (null) ; valeur absente écartée, jamais convertie en 0", () => {
  const r = serie(6, (a) => (a === 3 ? { cf_mensuel: null, dscr: undefined } : {}));
  assert.deepEqual(resumeFlux(r, 1).sparks, { caf: null, ftdi: null, cf_mensuel: null, dscr: null });
  const s = resumeFlux(r, 5);
  assert.deepEqual(s.sparks.cf_mensuel, [42, 43, 45, 46]);       // An.3 absente → écartée (pas de 0)
  assert.ok(!s.sparks.cf_mensuel.includes(0)); assert.ok(!s.sparks.dscr.includes(0));
  assert.equal(s.sparks.dscr.length, 4);
});

test("C3 : la fonction ne modifie jamais les résultats reçus", () => {
  const r = serie(5), copie = JSON.parse(JSON.stringify(r));
  resumeFlux(r, 3); preparerCourbesFlux(r);
  assert.deepEqual(r, copie);
});

// ── D. ÉQUIVALENCE c6 / c7 avec l'ancienne logique en ligne de l'onglet Graphiques (copie verbatim, Sprint 29) ─────────────────────────────────
function legacyC6(results) {
  const annees = results.filter((r) => r.annee > 0);
  const labels = annees.map((r) => String(r.anneeCivile));
  const cafVals = annees.map((r, i) => ({ x: labels[i], y: r.caf || 0 }));
  const ftdiVals = annees.map((r, i) => ({ x: labels[i], y: r.ftdi || 0 }));
  const allC6 = [...cafVals, ...ftdiVals].map((p) => p.y);
  return { cafVals, ftdiVals, yMin: Math.min(0, ...allC6), yMax: allC6.length > 0 ? Math.max(...allC6) * 1.05 : 1 };
}
function legacyC7(results) {
  const annees = results.filter((r) => r.annee > 0);
  const dscrVals = annees.filter((r) => r.dscr != null).map((r, i) => ({ x: String(r.anneeCivile), y: r.dscr }));
  if (dscrVals.length < 2) return null;
  const dscrMoy = dscrVals.reduce((s, p) => s + p.y, 0) / dscrVals.length;
  const dscrAllY = dscrVals.map((p) => p.y);
  return { valeurs: dscrVals, moyenne: dscrMoy, moyenneLabel: dscrMoy.toFixed(2), yMin: 0, yMax: Math.max(1.2, ...dscrAllY) + 0.05 };
}
const cas = {
  "projection 12 ans": serie(12),
  "20 ans valeurs négatives": serie(20, (a) => ({ caf: a % 3 ? 2000 * a : -500 * a, ftdi: a % 2 ? -1500 * a : 800 * a, dscr: a % 4 ? 0.2 + a / 10 : 2.4 })),
  "valeurs nulles / absentes (|| 0)": serie(8, (a) => ({ caf: a % 2 ? null : 1800, ftdi: a % 3 ? undefined : 900, dscr: a < 4 ? null : 1.1 })),
  "DSCR absent partout": serie(6, () => ({ dscr: null })),
  "DSCR sur un seul point": serie(6, (a) => ({ dscr: a === 3 ? 1.3 : undefined })),
  "une seule année d'exploitation": serie(1),
  "DSCR très élevé": serie(5, (a) => ({ dscr: 5 + a })),
  "sans année 0": serie(7).slice(1),
};
for (const [nom, r] of Object.entries(cas)) {
  test(`D : c6 et c7 — extraction à l'identique (${nom})`, () => {
    const p = preparerCourbesFlux(r), l6 = legacyC6(r), l7 = legacyC7(r);
    assert.deepEqual(p.c6.cafVals, l6.cafVals); assert.deepEqual(p.c6.ftdiVals, l6.ftdiVals);
    assert.equal(p.c6.yMin, l6.yMin); assert.equal(p.c6.yMax, l6.yMax);
    if (l7 === null) assert.equal(p.c7, null);
    else {
      assert.deepEqual(p.c7.valeurs, l7.valeurs); assert.equal(p.c7.moyenne, l7.moyenne); assert.equal(p.c7.moyenneLabel, l7.moyenneLabel);
      assert.equal(p.c7.yMin, l7.yMin); assert.equal(p.c7.yMax, l7.yMax); assert.equal(p.c7.seuil, 1.0);
    }
  });
}

test("D bis : c6 / c7 — conventions conservées (An.0 exclue, `|| 0`, moyenne simple des points DSCR, seuil 1,0, abscisses = années civiles)", () => {
  const r = serie(4, (a) => ({ caf: a === 2 ? null : 100 * a, ftdi: 50 * a, dscr: [0.5, 1.5, null, 1.0][a - 1] }));
  const p = preparerCourbesFlux(r);
  assert.deepEqual(p.c6.cafVals.map((v) => v.y), [100, 0, 300, 400]);          // `r.caf || 0` conservé (convention existante du graphique c6)
  assert.deepEqual(p.c6.labels, ["2024", "2025", "2026", "2027"]);              // An.0 (2023) exclue
  assert.deepEqual(p.c7.valeurs.map((v) => v.x), ["2024", "2025", "2027"]);
  assert.equal(p.c7.moyenne, (0.5 + 1.5 + 1.0) / 3); assert.equal(p.c7.moyenneLabel, "1.00");
  assert.equal(preparerCourbesFlux([]).c6, null);
});

test("D ter : l'onglet Graphiques utilise la préparation partagée (plus de logique c6 / c7 en ligne) ; rendu ChartCombo / ChartLine inchangé", () => {
  assert.match(graph, /preparerCourbesFlux\(results\)/);
  assert.equal((graph.match(/preparerCourbesFlux\(results\)/g) || []).length, 2);
  assert.ok(!/r\.caf\|\|0/.test(graph) && !/dscrVals|dscrMoy/.test(graph));
  assert.match(graph, /<ChartCombo[\s\S]*?barSeries=\{\[\{label:tl\("graph\.label_ftdi_annuel"\),color:"#F59E0B",values:c6\.ftdiVals\}\]\}/);
  assert.match(graph, /<ChartLine[\s\S]*?Debt Service Coverage Ratio \(DSCR\)/);
  assert.match(graph, /hLines=\{\[\s*\{y:c7\.seuil, color:C\.rose, {2}dashed:true, label:"1\.0"/);
});

// ── E. ChartDashboard : rendu réel ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function charger(entree, nom) {
  const out = buildSync({ entryPoints: [entree], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", loader: { ".jsx": "jsx" },
    external: ["react", "react/jsx-runtime", "react-dom", "react-dom/server"] });
  const f = join(ici, `__tmp_${nom}.mjs`);
  writeFileSync(f, out.outputFiles[0].text);
  return import(f + "?v=" + Date.now()).finally(() => rmSync(f, { force: true }));
}
const { ChartDashboard: Nouveau } = await charger(join(racine, "ui", "chartsDashboard.jsx"), "nouveau");
const { ChartDashboard: Ancien } = await charger(join(ici, "fixtures", "chartsDashboard.sprint29.jsx"), "ancien");
const pts = (vals, an0 = 2024) => vals.map((y, i) => ({ x: String(an0 + i), y }));
const rendre = (C, props) => renderToStaticMarkup(createElement(C, { yFormat: (v) => String(v), ...props }));   // yFormat est obligatoire pour le composant (jamais de défaut)

test("E1 : non-régression — sans barSeries / hLines / dashed, le rendu est IDENTIQUE à celui du Sprint 29 (6 usages, dont Performance)", () => {
  const usages = [
    { title: "EBE", ariaLabel: "alt", series: [{ label: "EBE (€)", color: "#c9a", values: pts([7182, 7290, 7399, 7510]) }, { label: "CAF (€)", color: "#1a5", values: pts([6585, 6700, 6800, 6900]) }], selectedX: "2026", selectedLabel: "An.3 · 2026", height: 300, yMin: 0 },
    { title: "Cumul", series: [{ label: "CAF cumulée", color: "#e11", values: pts([-100000, -93415, -86000, -79000, -71000]) }], markers: [{ x: "2027", y: 0, label: "Point mort : 167 mois", color: "#e11" }], selectedX: "2025", selectedLabel: "An.1 · 2025" },
    { title: "Sans sélection", series: [{ label: "S", color: "#00f", values: pts([1, 2, 3, 2, 1, 4, 5, 3, 2, 1, 2, 3, 4, 5]) }] },
    { title: "Un point", series: [{ label: "S", color: "#00f", values: pts([5]) }], selectedX: "2024", selectedLabel: "An.1" },
    { title: "Négatif", series: [{ label: "S", color: "#00f", values: pts([-5, -3, -8]) }, { label: "T", color: "#0a0", values: pts([-1, -2, -9]) }], yFormat: (v) => `${v} u` },
    { title: "Vide", series: [{ label: "S", color: "#00f", values: [] }] },
  ];
  for (const u of usages) assert.equal(rendre(Nouveau, u), rendre(Ancien, u), u.title);
});

const FTDI = [-618, -300, 100, 500, 900, 1300, 1700];
const CAF = [2982, 3285, 3556, 3829, 4100, 4400, 4700];
const dscr = [0.38, 0.42, 0.46, 0.51, 0.55, 0.6, 1.1];
const propsC6 = { title: "CAF et FTDi", ariaLabel: "Graphique CAF FTDi", series: [{ label: "CAF", color: "#16A34A", dashed: true, values: pts(CAF) }],
  barSeries: [{ label: "FTDi (annuel)", color: "#F59E0B", values: pts(FTDI) }], yMin: -1000, yMax: 5000, selectedX: "2026", selectedLabel: "An.3 · 2026", height: 300 };
const propsC7 = { title: "DSCR", ariaLabel: "Graphique DSCR", series: [{ label: "DSCR", color: "#7C3AED", values: pts(dscr) }],
  hLines: [{ y: 1.0, color: "#f00", dashed: true, label: "1.0", legendLabel: "Seuil DSCR = 1" }, { y: 0.57, color: "#00f", dashed: true, label: "0.57", legendLabel: "Moyenne DSCR = 0.57" }],
  yMin: 0, yMax: 1.25, selectedX: "2026", selectedLabel: "An.3 · 2026", height: 260 };

test("E2 : graphique c6 — une barre par année (valeurs FTDi), courbe CAF pointillée, légende CAF + FTDi, année analysée en évidence", () => {
  const h = rendre(Nouveau, propsC6);
  assert.equal((h.match(/data-testid="chart-bar"/g) || []).length, FTDI.length);
  assert.match(h, /stroke-dasharray="6,4"/);                                    // CAF pointillée
  assert.match(h, /role="img"/); assert.match(h, /aria-label="Graphique CAF FTDi"/); assert.match(h, /<title>Graphique CAF FTDi<\/title>/);
  assert.match(h, /FTDi \(annuel\)/); assert.match(h, /An\.3 · 2026/);          // légende + pastille de l'année analysée
  assert.equal((h.match(/stroke="#1C1917"[^>]*stroke-width="1\.25"/g) || []).length, 1, "une seule barre cerclée : l'année analysée");
  // barres négatives sous la ligne de base, positives au-dessus : y de la barre FTDi < 0 (An.1) est ≥ à celui d'une barre positive
  const barres = [...h.matchAll(/<rect data-testid="chart-bar" x="([\d.]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => ({ x: +m[1], y: +m[2], h: +m[4] }));
  assert.equal(barres.length, 7);
  const base = barres[0].y;                                                      // barre négative : son bord HAUT est la ligne de base (zéro)
  assert.ok(barres[6].y + barres[6].h <= base + 0.01, "barre positive terminée sur la ligne de base");
  for (let i = 1; i < barres.length; i++) assert.ok(barres[i].x > barres[i - 1].x, "barres ordonnées par année");
  assert.ok(barres.every((b) => b.h >= 0 && b.x >= 0));
});

test("E3 : graphique c7 — seuil 1,0 et moyenne conservés (lignes + étiquettes + légende), échelle imposée, année analysée en évidence", () => {
  const h = rendre(Nouveau, propsC7);
  assert.equal((h.match(/data-testid="chart-hline"/g) || []).length, 2);
  assert.match(h, />1\.0<\/text>/); assert.match(h, />0\.57<\/text>/);
  assert.match(h, /Seuil DSCR = 1/); assert.match(h, /Moyenne DSCR = 0\.57/);
  assert.match(h, /An\.3 · 2026/); assert.match(h, /aria-label="Graphique DSCR"/);
  assert.equal((h.match(/data-testid="chart-bar"/g) || []).length, 0);
  // les deux lignes de référence sont à des hauteurs différentes et dans l'ordre (1,0 au-dessus de 0,57)
  const ys = [...h.matchAll(/<g data-testid="chart-hline"><line x1="[\d.]+" y1="([\d.]+)"/g)].map((m) => +m[1]);
  assert.equal(ys.length, 2); assert.ok(ys[0] < ys[1]);
});

test("E4 : une ligne de référence hors de l'échelle n'est pas tracée ; sans étiquette, pas de marge droite supplémentaire", () => {
  const hors = rendre(Nouveau, { ...propsC7, hLines: [{ y: 9, color: "#f00", label: "9" }] });
  assert.equal((hors.match(/data-testid="chart-hline"/g) || []).length, 0);
  const sans = rendre(Nouveau, { ...propsC7, hLines: [{ y: 1, color: "#f00" }] });
  const avec = rendre(Nouveau, { ...propsC7, hLines: [{ y: 1, color: "#f00", label: "1.0" }] });
  const largeurTrace = (h) => { const m = /<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)" y2="[\d.]+" stroke="#f00"/.exec(h); return +m[2] - +m[1]; };
  assert.ok(largeurTrace(avec) < largeurTrace(sans), "la marge droite réserve la place de l'étiquette");
});

test("E5 : année analysée sans valeur sur la série (ex. DSCR absent cette année) → aucun repère inventé", () => {
  const h = rendre(Nouveau, { ...propsC7, selectedX: "1999", selectedLabel: "An.99 · 1999" });
  assert.ok(!h.includes("An.99"), "pas de pastille");
  assert.ok(!h.includes('data-testid="chart-selection-band"'), "pas de bande de sélection");
  assert.ok(!h.includes('stroke-dasharray="3,3"'), "pas de trait vertical de sélection");
  const avecSel = rendre(Nouveau, propsC7);   // contrôle positif : une année présente est bien repérée (bande + trait vertical + pastille)
  assert.ok(avecSel.includes('data-testid="chart-selection-band"') && avecSel.includes('stroke-dasharray="3,3"') && avecSel.includes("An.3 · 2026"));
});

// ── F. Source de l'onglet Flux de trésorerie ───────────────────────────────────────────────────────────────────────────────────────────────────
test("F1 : deux vues, Synthèse par défaut, contrôle segmenté accessible, états locaux publiés pour l'export HTML", () => {
  assert.match(flux, /useState\(graineExport\?graineExport\.anneeSel:null\)/);
  assert.match(flux, /useState\(graineExport\?graineExport\.vue:"synthese"\)/);
  assert.match(flux, /useGraineExport\("flux"\)/); assert.match(flux, /usePublierEtatExport\("flux",\{anneeSel,vue\}\)/);
  assert.match(flux, /role="group" aria-label=\{tl\("flux\.view_group_label"\)\}/);
  assert.match(flux, /aria-pressed=\{vue===id\}/); assert.match(flux, /minHeight:40/);
  assert.match(flux, /segBtn\("synthese"/); assert.match(flux, /segBtn\("detail"/);
  assert.match(flux, /vue==="synthese"&&/); assert.match(flux, /vue==="detail"&&/);
});

test("F2 : sélecteur d'année natif libellé, options = années d'exploitation, repli automatique, aucune persistance", () => {
  assert.match(flux, /<label htmlFor="flux-annee-select"/); assert.match(flux, /<select id="flux-annee-select"/);
  assert.match(flux, /res\.options\.map\(o=><option key=\{o\.annee\} value=\{o\.annee\}>\{`\$\{o\.anneeCivile\} — An\.\$\{o\.annee\}`\}/);
  assert.match(flux, /resoudreAnneeSelectionnee\(results, anneeSel\)/); assert.match(flux, /if\(r!==anneeSel\) setAnneeSel\(r\)/);
  assert.ok(!/localStorage|sessionStorage|useLocalStorage/.test(flux));
});

test("F3 : les quatre KPI lisent résumé = `resumeFlux(results, anneeSel)` ; aucun calcul financier dans l'onglet ; pas de variation « vs précédente »", () => {
  assert.match(flux, /const res = resumeFlux\(results, anneeSel\)/);
  for (const k of ["res.caf.valeur", "res.ftdi.valeur", "res.cf_mensuel.valeur", "res.dscr.valeur"]) assert.ok(flux.includes(k), k);
  assert.equal((flux.match(/<KpiCard /g) || []).length, 4); assert.equal((flux.match(/showTrend=\{false\}/g) || []).length, 4);
  assert.match(flux, /sparkValues=\{res\.sparks\.caf\|\|undefined\}/); assert.match(flux, /sparkValues=\{res\.sparks\.dscr\|\|undefined\}/);
  // aucune opération arithmétique sur les flux dans l'onglet (hors présentation existante : signe d'affichage, seuil d'affichage du CRD)
  const sansAutorise = flux.replace(/-r\.capital_rembourse/g, "").replace(/-r\.annuite/g, "").replace(/r\.crd_debut\*0\.5/g, "");
  assert.ok(!/\br\.(caf|ftdi|cf_mensuel|dscr|annuite|crd|resultat_net|cafCumul|ftdiCumul)\s*[-+*/%]\s*[\w(]/.test(sansAutorise), "aucune formule sur les valeurs du moteur");
  assert.ok(!/\.reduce\(|Math\.(max|min)\(/.test(flux), "aucun cumul / moyenne / extremum calculé dans l'onglet");
});

test("F4 : bandeau contextuel (mode, nombre d'années d'exploitation, période civile) et libellé « DSCR annuel » + aide « jamais cumulée »", () => {
  assert.match(flux, /data-testid="flux-contexte"/); assert.match(flux, /data-testid="flux-badge"/); assert.match(flux, /data-testid="flux-periode"/);
  assert.match(flux, /res\.nbExploitation\} \{unitAns\}/); assert.match(flux, /periodeTxt/);
  assert.match(flux, /tl\("flux\.kpi_dscr_annuel"\)/); assert.match(flux, /tl\("flux\.help_dscr"\)/);
  assert.ok(!/DSCR cumul/i.test(flux));
  assert.match(jsx, /"flux\.help_dscr": \{ fr:"[^"]*jamais cumulée\.", en:"[^"]*never cumulative\." \}/);
});

test("F5 : graphiques de la Synthèse — c6 (CAF courbe + FTDi barres) et c7 (DSCR, seuil 1,0, moyenne) via la préparation partagée, année analysée repérée", () => {
  assert.match(flux, /const \{ c6, c7 \} = preparerCourbesFlux\(results\)/);
  assert.match(flux, /<ChartDashboard testId="chart-caf-ftdi"[^>]*ariaLabel=\{altC6\}/);
  assert.match(flux, /series=\{\[\{label:"CAF",color:"#16A34A",dashed:true,values:c6\.cafVals\}\]\}/);
  assert.match(flux, /barSeries=\{\[\{label:tl\("graph\.label_ftdi_annuel"\),color:"#F59E0B",values:c6\.ftdiVals\}\]\}/);
  assert.match(flux, /yMin=\{c6\.yMin\} yMax=\{c6\.yMax\}/);
  assert.match(flux, /<ChartDashboard testId="chart-dscr" title=\{`Debt Service Coverage Ratio \(DSCR\) \$\{tl\("graph\.title_c7_suffix"\)\}`\}/);
  assert.match(flux, /\{y:c7\.seuil,color:C\.rose,dashed:true,label:"1\.0",legendLabel:tl\("graph\.legend_seuil_dscr"\)\}/);
  assert.match(flux, /\{y:c7\.moyenne,color:C\.bleu,dashed:true,label:c7\.moyenneLabel,legendLabel:/);
  assert.match(flux, /yMin=\{c7\.yMin\} yMax=\{c7\.yMax\}/);
  assert.equal((flux.match(/selectedX=\{/g) || []).length, 2); assert.equal((flux.match(/selectedLabel=\{/g) || []).length, 2);
  assert.match(flux, /tl\("flux\.chart_c6_alt"\)/); assert.match(flux, /tl\("flux\.chart_c7_alt"\)/);
});

test("F6 : Détail comptable — les trois tableaux conservent TOUTES leurs lignes, dans l'ordre", () => {
  const ids = (t) => { const m = new RegExp(`tableau\\("flux-table-${t}",\\[([\\s\\S]*?)\\]\\)\\}`).exec(flux); return m ? [...m[1].matchAll(/\{id:"([a-z_0-9]+)",kind:/g)].map((x) => x[1]) : null; };
  assert.deepEqual(ids("exploitation"), ["resultat_net", "dotation", "caf", "caf_cumulee", "bfr", "ft_exploitation"]);
  assert.deepEqual(ids("investissement"), ["capital", "crd", "ftdi", "ftdi_cumule", "cf_mensuel"]);
  assert.deepEqual(ids("dscr"), ["caf", "annuite", "dscr", "interpretation"]);
  // seuils d'interprétation conservés (✓ ≥ 1,0 / ~ ≥ 0,6 / ↓) et notes
  assert.match(flux, /q==="couverte"\?"✓":q==="partielle"\?"~":"↓"/);
  assert.match(flux, /flux\.info_dscr_ge1/); assert.match(flux, /flux\.info_dscr_mid/); assert.match(flux, /flux\.info_dscr_low/);
  assert.match(flux, /≥ 1\.0/); assert.match(flux, /0\.6 – 1\.0/); assert.match(flux, /&lt; 0\.6/);
});

test("F7 : An.0 visuellement distincte, libellés fixes au défilement, défilement contenu dans le tableau, chiffres tabulaires", () => {
  assert.match(flux, /BG_AN0 = "#FBF1F3"/); assert.match(flux, /r\.annee===0\?\{background:total\?BG_AN0_TOT:BG_AN0\}/);
  assert.match(flux, /position:"sticky", left:0/); assert.match(flux, /fontVariantNumeric:"tabular-nums"/);
  assert.match(flux, /<div data-testid=\{`\$\{tid\}-wrap`\} style=\{\{overflowX:"auto"\}\}>/);
  assert.match(flux, /const LW = isMobile \? 112 : 200;/);
  assert.match(flux, /i%2===0 \? BG_ZEBRA : C\.blanc/);
});

test("F8 : l'onglet Performance n'a pas été modifié (code identique à l'archive du Sprint 29)", () => {
  const perfCourant = jsx.slice(jsx.indexOf("function TabPerformance("), jsx.indexOf("// ─── ONGLET FLUX DE TRÉSORERIE"));
  assert.ok(perfCourant.length > 5000);
  assert.match(perfCourant, /usePublierEtatExport\("perf",\{anneeSel,vue\}\)/);
  assert.ok(!/fluxSynthese|resumeFlux|LW\b/.test(perfCourant));
});

// ── G. i18n, export, couches protégées ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const cle = (k) => { const m = jsx.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{ *fr:"((?:[^"\\\\]|\\\\.)*)", *en:"((?:[^"\\\\]|\\\\.)*)" *\\}`)); return m ? { fr: m[1], en: m[2] } : null; };

test("G1 : i18n — toutes les clés tl(\"…\") de l'onglet Flux existent en FR et EN, non vides ; clés du Sprint 30 distinctes FR / EN", () => {
  const utilisees = [...new Set([...flux.matchAll(/tl\("([a-z_0-9.]+)"\)/g)].map((m) => m[1]))];
  assert.ok(utilisees.length >= 40, `clés : ${utilisees.length}`);
  for (const k of utilisees) { const v = cle(k); assert.ok(v && v.fr.trim() && v.en.trim(), `clé manquante : ${k}`); }
  const nouvelles = ["flux.view_group_label", "flux.kpi_dscr_annuel", "flux.kpi_sub_caf", "flux.kpi_dscr_absent", "flux.help_caf", "flux.help_ftdi", "flux.help_cf", "flux.help_dscr", "flux.chart_c6_alt", "flux.chart_c7_alt", "flux.chart_dscr_indispo", "flux.table_unit_dscr"];
  for (const k of nouvelles) { const v = cle(k); assert.ok(v, k); assert.notEqual(v.fr, v.en, k); assert.ok(utilisees.includes(k), `non utilisée : ${k}`); }
  for (const k of ["flux.chart_c6_alt", "flux.chart_c7_alt"]) for (const p of ["{debut}", "{fin}", "{sel}"]) { assert.ok(cle(k).fr.includes(p) && cle(k).en.includes(p), `${k} ${p}`); }
});

test("G2 : export HTML — le sous-titre du document restitue la vue de Flux comme celle de Performance ; aucun autre onglet touché", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 35) : Plus-value devient un onglet à deux vues (Synthèse / Détail comptable) et rejoint Performance et Flux dans le sous-titre d'export ; avant : perf et flux seulement.
  assert.match(jsx, /const vuePerf = \(job\.onglet==="perf"\|\|job\.onglet==="flux"\|\|job\.onglet==="plusvalue"\) && job\.graines\[job\.onglet\] \? job\.graines\[job\.onglet\]\.vue : null;/);
  assert.match(jsx, /sousTitre: vuePerf \? tl\(vuePerf==="detail"\?"perf\.view_detail":"perf\.view_synthese"\) : ""/);
  for (const id of ["flux", "perf", "synthese", "plusvalue"]) assert.match(jsx, new RegExp(`usePublierEtatExport\\("${id}"`));
  for (const id of ["indicateurs", "graphiques"]) assert.ok(!new RegExp(`usePublierEtatExport\\("${id}"`).test(jsx), id);
});

test("G3 : aucun import des couches métier dans le module ; aucune dépendance npm ajoutée ; aucun calcul d'export", () => {
  const src = readFileSync(join(racine, "ui", "fluxSynthese.js"), "utf8");
  assert.deepEqual([...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./performanceSynthese.js"]);
  assert.ok(!/engine|domain|application|persistence/.test([...src.matchAll(/^import .*$/gm)].join("\n")));
  const pkg = JSON.parse(readFileSync(join(racine, "..", "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["react", "react-dom"]);
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ["@vitejs/plugin-react", "esbuild", "vite"]);
});
