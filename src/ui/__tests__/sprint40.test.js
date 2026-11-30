import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";
import { calculerTableauxPlusValue } from "../plusValueTableaux.js";
import { valeursLignesPatrimoine } from "../plusValueLignes.js";
import { construireSyntheseEnrichissement, enrichissementBrut, enrichissementNet } from "../syntheseEnrichissement.js";

// Sprint 40 — onglet Synthèse : tableau unique de 5 lignes (affichage uniquement). Aucune formule métier recréée ni modifiée.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const d = source.indexOf("function TabSyntheseResultats("); assert.ok(d > 0);
const synth = source.slice(d, source.indexOf("function TabPlusValue(", d));
const lab = (k, l = "fr") => { const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]*)",\\s*en:"([^"]*)"`)); assert.ok(m, k); return l === "fr" ? m[1] : m[2]; };

const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bien = () => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: "205000", annee_achat: "2024", prets: [{ id: "p1", label: "Prêt 1", ...PRET }] });
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const sim = (loyer, duree = 8) => computeSimulation(bien(), { duree_projection: duree, loyer_initial: String(loyer), revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30 }, HYP);
const ligne = (annee, caf, pv, impot, extra = {}) => ({ annee, anneeCivile: 2024 + annee, caf_cumul: caf, pv_cumulee: pv, impot_revente: impot, vnr: 1, ...extra });

test("Test 1 — les 5 lignes sont rendues dans le bon ordre et rien d'autre (ni graphique, ni sélecteur, ni KPI, ni second tableau)", () => {
  const ids = [...synth.matchAll(/data-testid="synthese-row-([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["caf", "pv", "brut", "impot", "net"]);
  assert.equal((synth.match(/<table/g) || []).length, 1, "un seul tableau");
  assert.doesNotMatch(synth, /<PaybackBlock|<ChartLine|<ChartDashboard|<select|<TableauEnrichissementPatrimonial|KpiCard|setAnneeSel/);
  const L = ["sr.row_caf", "sr.row_pv", "sr.row_brut", "sr.row_impot", "sr.row_net"].map((k) => lab(k));
  assert.deepEqual(L, ["CAF cumulée", "Plus-value latente cumulée", "Enrichissement brut cumulé", "Impôt lié à la revente", "Enrichissement net généré"]);
  assert.ok(synth.includes("syn&&syn.enrichissementNet") && synth.includes("syn&&syn.enrichissementBrut"));
});

test("Test 2 (§7) — cas de contrôle : 32 000 + 85 000 = 117 000 ; 117 000 − 12 000 = 105 000", () => {
  const r = construireSyntheseEnrichissement([ligne(0, 0, 0, 0), ligne(1, 32000, 85000, 12000)]);
  assert.equal(r.cafCumulee, 32000); assert.equal(r.plusValueLatenteCumulee, 85000); assert.equal(r.impotRevente, 12000);
  assert.equal(r.enrichissementBrut, 117000); assert.equal(r.enrichissementNet, 105000);
  assert.equal(enrichissementBrut(32000, 85000), 117000); assert.equal(enrichissementNet(117000, 12000), 105000);
});

test("Tests 3-7 — valeurs identiques aux sources (CAF cumulée du moteur, Détail comptable Plus-value), même horizon, brut et net = opérations simples", () => {
  for (const res of [sim(1100, 8), sim(1800, 12)]) {
    const apport = apportInvestissement(bien(), true);
    const imp = (r) => (r.annee % 2 ? 4321 : 0);   // règle d'impôt fictive injectée : le helper doit relire exactement ce que Plus-value affiche
    const tabs = calculerTableauxPlusValue(res, apport, imp);
    const r = construireSyntheseEnrichissement(tabs);
    const derniere = res[res.length - 1];
    assert.equal(r.annee, derniere.annee, "horizon = dernière année de l'étude");
    assert.equal(r.cafCumulee, derniere.cafCumul, "CAF cumulée = valeur du moteur");
    const x = tabs.find((t) => t.annee === derniere.annee);
    const ligneDetail = valeursLignesPatrimoine(derniere, x, { prixAchat: 0, refPrixAchat: 0, capInit: 0, cumulAmort: 0 });
    assert.equal(r.plusValueLatenteCumulee, ligneDetail["pv-cumulee"], "= ligne « Plus-value latente cumulée » du Détail comptable");
    assert.equal(r.impotRevente, Math.abs(ligneDetail["impot"]), "= ligne « Impôt lié à la revente » du Détail comptable (affichée en soustraction)");
    assert.equal(r.enrichissementBrut, r.cafCumulee + r.plusValueLatenteCumulee);
    assert.equal(r.enrichissementNet, r.enrichissementBrut - r.impotRevente);
  }
});

test("Test 8 — impôt de revente nul : net = brut", () => {
  const r = construireSyntheseEnrichissement([ligne(1, 10000, 20000, 0)]);
  assert.equal(r.impotRevente, 0); assert.equal(r.enrichissementNet, r.enrichissementBrut); assert.equal(r.enrichissementNet, 30000);
});

test("Test 9 — montants négatifs ou nuls : arithmétique exacte, jamais masquée ; valeur absente → null (« — »), jamais 0", () => {
  let r = construireSyntheseEnrichissement([ligne(3, -15000, 5000, 0)]);
  assert.equal(r.enrichissementBrut, -10000); assert.equal(r.enrichissementNet, -10000);
  r = construireSyntheseEnrichissement([ligne(3, -15000, -5000, 0)]);
  assert.equal(r.enrichissementBrut, -20000);
  r = construireSyntheseEnrichissement([ligne(3, 0, 0, 0)]);
  assert.equal(r.enrichissementBrut, 0); assert.equal(r.enrichissementNet, 0);
  r = construireSyntheseEnrichissement([ligne(3, null, 5000, 0)]);
  assert.equal(r.enrichissementBrut, null); assert.equal(r.enrichissementNet, null);
  r = construireSyntheseEnrichissement([ligne(3, 1000, 5000, 0, { vnr: null })]);
  assert.equal(r.impotRevente, null); assert.equal(r.enrichissementNet, null);
  assert.equal(construireSyntheseEnrichissement([ligne(0, 0, 0, 0)]), null, "An.0 seule : pas de synthèse");
  assert.equal(construireSyntheseEnrichissement([]), null);
  assert.equal(enrichissementBrut(NaN, 1), null); assert.equal(enrichissementNet(1, undefined), null);
});

test("Test 7 — horizon : la dernière année change avec la durée de l'étude ; Rétrospectif aussi", () => {
  const apport = apportInvestissement(bien(), true);
  for (const n of [3, 8, 15]) assert.equal(construireSyntheseEnrichissement(calculerTableauxPlusValue(sim(1500, n), apport)).annee, n);
  const tabs = [ligne(0, 0, 0, 0), ligne(5, 5, 5, 0), ligne(2, 2, 2, 0), ligne(4, 4, 4, 0)];   // ordre quelconque
  assert.equal(construireSyntheseEnrichissement(tabs).annee, 5);
});

test("Test 10 — présentation : montants à droite, ligne brut distinguée, ligne nette dominante, défilement horizontal, FR/EN", () => {
  assert.ok(/data-testid="synthese-val-caf"[^>]*S\.tdRight|S\.tdRight[^}]*\}\}[^>]*>\{montant\(syn&&syn\.cafCumulee\)/.test(synth) || synth.includes("S.tdRight"));
  assert.ok(synth.includes("S.tdTotalRight") && synth.includes("background:C.noir"), "lignes de total distinguées, net sur fond sombre");
  assert.ok(synth.includes("fontSize:16") && synth.includes("fontSize:15"), "le net domine");
  assert.ok(synth.includes('overflowX:"auto"'));
  for (const k of ["sr.page_title", "sr.page_heading", "sr.page_sub", "sr.table_aria", "sr.col_ligne", "sr.col_montant", "sr.row_caf", "sr.row_pv", "sr.row_brut", "sr.row_impot", "sr.row_net", "sr.horizon", "sr.empty_title"]) {
    assert.ok(lab(k, "fr").length > 0 && lab(k, "en").length > 0, k);
  }
  assert.equal(lab("nav.synthese_resultats"), "Synthèse"); assert.notEqual(lab("nav.synthese_resultats"), lab("guide.section.synthese"));
});

test("Test 11 — aucun moteur ni autre onglet touché : le helper n'importe rien, aucune couche engine/domain/application/persistence ne le référence", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const h = readFileSync(join(racine, "ui", "syntheseEnrichissement.js"), "utf8");
  assert.doesNotMatch(h.replace(/\/\/.*$/gm, ""), /\bimport\b/);
  for (const dd of ["engine", "domain", "application", "persistence"]) {
    const walk = (p) => readdirSync(p).flatMap((f) => { const q = join(p, f); return statSync(q).isDirectory() ? (f === "__tests__" ? [] : walk(q)) : q.endsWith(".js") ? [q] : []; });
    for (const f of walk(join(racine, dd))) assert.doesNotMatch(readFileSync(f, "utf8"), /syntheseEnrichissement/, f);
  }
  assert.ok(synth.includes('useGraineExport("synthese_resultats")') && synth.includes('usePublierEtatExport("synthese_resultats"'), "registre d'export HTML conservé (Sprint 29)");
  assert.ok(synth.includes("construireTableauxPlusValue("), "source unique partagée avec l'onglet Plus-value");
});
