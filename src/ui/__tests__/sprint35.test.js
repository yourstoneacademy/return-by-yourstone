import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";
import { calculerTableauxPlusValue } from "../plusValueTableaux.js";
import { LIGNES_PATRIMOINE, valeursLignesPatrimoine } from "../plusValueLignes.js";

// Sprint 35 — Plus-value : sous-onglets Synthèse / Détail comptable. Aucune formule modifiée : on compare le Détail aux données du moteur et aux lignes de la Synthèse.
// Les contrôles de rendu (20 colonnes sans défilement, tablette, mobile) sont dans recette/recette35.py (navigateur) — ici : logique pure et structure du code.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const fn = (nom, suivant) => { const d = source.indexOf(`function ${nom}(`); assert.ok(d > 0, nom); return source.slice(d, source.indexOf(`function ${suivant}(`, d)); };
const pv = fn("TabPlusValue", "TabIndicateurs");
const detail = fn("DetailPatrimonial", "TableauEnrichissementPatrimonial");
const lab = (k) => { const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]*)"`)); assert.ok(m, k); return m[1]; };

const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bien = (vv = "205000") => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: vv, annee_achat: "2024", prets: [{ id: "p1", label: "Prêt 1", ...PRET }] });
const sim = (loyer, duree, reval = 2, vv = "205000") => computeSimulation(bien(vv), { duree_projection: duree, loyer_initial: String(loyer), revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30 },
  { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: reval });
const AN = { loyers_hc: "12000", charges_copro: "800", assurance_pno: "150", taxe_fonciere: "900" };
const retro = (n) => computeAllYears(bien(), Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), AN])), { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 });
const lignes = (res, isSim) => {
  const t = calculerTableauxPlusValue(res, apportInvestissement(bien(), isSim));
  const capInit = res.find((r) => r.annee === 0)?.crd || 0;
  return res.map((r) => valeursLignesPatrimoine(r, t.find((x) => x.annee === r.annee), { prixAchat: 200000, capInit }));
};

// ── A. Sous-onglets ───────────────────────────────────────────────────────────────────────────────────────────────
test("Tests 1-3 — Plus-value : Synthèse par défaut, bascule vers Détail comptable et retour (même contrôle segmenté que Performance / Flux)", () => {
  assert.match(pv, /useState\(graineExport\?graineExport\.vue:"synthese"\)/, "Synthèse par défaut");
  assert.ok(pv.includes('data-testid="pv-view-toggle"') && pv.includes("pv-view-${id}") && pv.includes("onClick={()=>setVue(id)}"));
  assert.ok(pv.includes('[["synthese",tl("perf.view_synthese")],["detail",tl("perf.view_detail")]]'), "mêmes libellés que Performance / Flux (Synthèse, Détail comptable)");
  assert.equal(lab("perf.view_detail"), "Détail comptable");
  assert.ok(pv.includes('aria-pressed={vue===id}'));
  // même style que les contrôles de Performance et de Flux
  const perf = fn("TabPerformance", "TabFlux"), flux = source.slice(source.indexOf("function TabFlux("), source.indexOf("function TabFlux(") + 40000);
  for (const f of [perf, flux]) assert.ok(f.includes("background:vue===id?C.noir:\"transparent\"") && f.includes("minHeight:40,padding:\"0 18px\""));
  assert.ok(pv.includes("background:vue===id?C.noir:\"transparent\"") && pv.includes("minHeight:40,padding:\"0 18px\""));
  assert.ok(pv.includes('vue==="synthese"&&(<div data-testid="pv-synthese">') && pv.includes('vue==="detail"&&(<DetailPatrimonial'));
  // données de l'étude jamais touchées par la bascule : état purement local, aucun setter métier dans le composant
  assert.ok(!/setBien|setAnnees|onChange\(/.test(pv));
});
test("Export HTML : la vue de Plus-value est publiée, amorcée et reprise en sous-titre du document", () => {
  assert.ok(pv.includes('useGraineExport("plusvalue")') && pv.includes('usePublierEtatExport("plusvalue",{vue,anneeSel})')   /* ADAPTATION JUSTIFIÉE (Sprint 37) : l'année analysée est publiée avec la vue */);
  assert.ok(source.includes('job.onglet==="plusvalue") && job.graines[job.onglet]'));
});

// ── B. Synthèse inchangée ─────────────────────────────────────────────────────────────────────────────────────────
test("Tests 4-6 — Synthèse : 4 KPI conservés (arbitrage fondateur : EPN conservé), tableau supprimé, sélecteur d'année An.1 à An.N", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : le tableau de 10 lignes est supprimé de la Synthèse (doublon du Détail) ; les 4 KPI se lisent pour l'année analysée.
  const synth = pv.slice(pv.indexOf('data-testid="pv-synthese"'), pv.indexOf('vue==="detail"'));
  assert.equal((synth.match(/<KpiCard/g) || []).length, 4);
  for (const k of ["pv.kpi_valeur_venale", "pv.pv_latente_cumulee", "pv.kpi_vnr", "pv.kpi_enrichissement"]) assert.ok(synth.includes(`tl("${k}")`), k);
  assert.ok(synth.includes('value={enrichissementSel!=null?fmt.eur(enrichissementSel):"—"}'), "4ᵉ KPI = EPN existant, lu pour l'année analysée");
  assert.ok(!/data-testid="pv-row-/.test(synth) && !synth.includes("<table"), "tableau supprimé de la Synthèse");
  assert.ok(!synth.includes("pv-note-enp") && !synth.includes("pv-note-impot") && !synth.includes('tl("pv.note_vnr")'), "notes du tableau supprimées");
  assert.ok(synth.includes('data-testid="pv-annee-select"') && synth.includes("exploit.map(o=>"), "sélecteur An.1 à An.N (An.0 exclu)");
  assert.ok(pv.includes("resoudreAnneeSelectionnee(results, anneeSel)") && pv.includes("useState(graineExport?graineExport.anneeSel:null)"), "An.1 par défaut, mécanisme de Performance / Flux");
  assert.ok(!synth.includes("pv-detail"), "rien du Détail dans la Synthèse");
});

// ── C. Détail comptable : lignes, ordre, cohérence ───────────────────────────────────────────────────────────────────
test("Tests 5-6 — Détail : les 10 lignes d'origine, même ordre, mêmes libellés ; lignes Sprint 36 et VNC (Sprint 37)", () => {
  assert.deepEqual(LIGNES_PATRIMOINE, ["vv", "prix", "pv-annuelle", "pv-cumulee", "reval", "crd", "capital", "vnr", "impot", "enp"]);
  // ADAPTATION JUSTIFIÉE (Sprint 37) : la Synthèse n'a plus de tableau ; le Détail s'itère sur LIGNES_DETAIL_PATRIMOINE = les 10 lignes + dotation, amortissements cumulés (Sprint 36) et VNC (Sprint 37).
  assert.ok(detail.includes("LIGNES_DETAIL_PATRIMOINE.map("));
  assert.equal([...detail.matchAll(/^\s+"([a-z-]+)":\s+\{kind:/gm)].length, 15);   // Sprint 38 : +Base taxable, +Taux applicable
  for (const k of ["pv.kpi_valeur_venale", "pv.row_ref_prix_achat", "pv.pv_latente_annuelle", "pv.pv_latente_cumulee", "pv.row_reval_cumulee", "flux.term_crd", "pv.row_capital_rembourse_cumule", "pv.term_vnr", "pv.t1_row_impot", "pv.row_enp", "pv.row_vnc"]) {
    assert.ok(detail.includes(`tl("${k}")`), `libellé ${k} présent dans le Détail`);
  }
});
test("Détail alimenté par les mêmes données que les KPI de la Synthèse (aucune logique financière propre, aucun import de moteur)", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : les tableaux fiscalisés (VNC, impôt de revente) viennent du helper unique construireTableauxPlusValue, appelé par Plus-value et par le tableau EPN de l'onglet Synthèse.
  assert.ok(pv.includes("<DetailPatrimonial results={results} tableaux={tableaux} tousAnnees={tousAnnees} prixAchat={prixAchat} refPrixAchat={origine} vncParAnnee={vncParAnnee} baseTaxableParAnnee={baseTaxableParAnnee} tauxParAnnee={tauxParAnnee} bareme={bareme}/>"));
  assert.ok(pv.includes("construireTableauxPlusValue(results, bien, isSimulation, hypotheses, simHypotheses)"), "tableaux = même helper que la Synthèse");
  assert.equal((source.match(/=\s*construireTableauxPlusValue\(results, bien, isSimulation, hypotheses, simHypotheses\)/g) || []).length, 2, "Plus-value + tableau EPN de la Synthèse — le Détail n'en rappelle aucun");
  assert.equal((source.match(/calculerTableauxPlusValue\(/g) || []).length, 1, "unique appel, dans le helper");
  const mod = readFileSync(join(racine, "ui", "plusValueLignes.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(mod, /from\s+["'].*\/(engine|application|persistence|domain)/);
  assert.doesNotMatch(mod, /Math\.|\*\s*\d|toFixed/, "aucune formule : lecture et conventions d'affichage seulement");
});
function verifier(res, isSim, nom) {
  const t = calculerTableauxPlusValue(res, apportInvestissement(bien(), isSim));
  const L = lignes(res, isSim);
  assert.equal(L.length, res.length, nom);
  const capInit = res.find((r) => r.annee === 0).crd;
  L.forEach((v, i) => {
    const r = res[i], x = t[i];
    assert.equal(v["vv"], r.valeur_venale, `${nom} vv An.${r.annee}`);
    assert.equal(v["prix"], 200000);
    assert.equal(v["pv-annuelle"], x.pv_annuelle);
    assert.equal(v["pv-cumulee"], r.plus_value_latente);
    assert.equal(v["reval"], r.annee > 0 ? r.plus_value_latente / 200000 : null);
    assert.equal(v["crd"], r.crd);
    assert.equal(v["capital"], capInit - r.crd > 0 ? capInit - r.crd : null);
    assert.equal(v["vnr"], r.valeur_nette_revente);
    assert.equal(v["vnr"], r.valeur_venale - r.crd, "VNR du moteur = valeur vénale − CRD");
    assert.equal(v["impot"], 0 === x.impot_revente ? 0 : -x.impot_revente);
    assert.equal(v["enp"], x.vnr - x.impot_revente);
    assert.equal(v["enp"], v["vnr"] - 0, "impôt neutralisé : ENP = VNR");
  });
  return L;
}
test("Tests 7-8 — valeurs du Détail = moteur / tableaux, projet de 20 années (An.0…An.19) — Projection", () => {
  const L = verifier(sim(1800, 19), true, "20 ans");
  assert.equal(L.length, 20);
});
test("Test 9 — projets de moins de 20 années : seules les années existantes (aucune colonne inventée)", () => {
  for (const n of [1, 3, 7]) assert.equal(verifier(sim(1500, n), true, `${n} ans`).length, n + 1);
  assert.equal(verifier(retro(3), false, "rétro 3").length, 4);
});
test("Test 10 — valeurs positives : valorisation +2 %/an, plus-values > 0, ENP > 0 en fin de période", () => {
  const L = verifier(sim(1800, 12), true, "positif");
  assert.ok(L.at(-1)["pv-cumulee"] > 0 && L.at(-1)["pv-annuelle"] > 0 && L.at(-1)["enp"] > 0);
});
test("Test 11 — valeurs nulles : revalorisation 0 % et valeur d'acquisition = prix → plus-values 0, revalorisation 0, (— : capital remboursé absent en An.0)", () => {
  const L = verifier(sim(1500, 6, 0, "200000"), true, "nul");
  L.forEach((v) => { assert.equal(v["pv-cumulee"], 0); assert.equal(v["pv-annuelle"], 0); });
  assert.equal(L[0]["reval"], null, "An.0 : pas de revalorisation cumulée");
  assert.equal(L[1]["reval"], 0);
  assert.equal(L[0]["capital"], null);
});
test("Test 12 — valeurs négatives : dévalorisation −3 %/an → plus-values négatives, VNR et ENP négatifs (valeur vénale inférieure au capital restant dû)", () => {
  const L = verifier(sim(1500, 19, -3, "170000"), true, "négatif");   // valeur d'acquisition 170 000 < prêt 180 000 : VNR négative dès An.0
  assert.ok(L[0]["pv-cumulee"] < 0 && L.at(-1)["pv-annuelle"] < 0 && L.at(-1)["pv-cumulee"] < 0);
  assert.ok(L.some((v) => v["vnr"] < 0 && v["enp"] < 0), "au moins une année à VNR / ENP négatifs");
  assert.ok(L.at(-1)["reval"] < 0);
});
test("Test 13 — formatage : montants sans symbole « € » (unité annoncée), signe « + » des plus-values, tirets pour les valeurs absentes ; jamais de troncature (nowrap, défilement en repli)", () => {
  assert.ok(detail.includes("fmt.pct(v,1)") && detail.includes('(v>=0?"+":"")+eurSansSymbole(v)'));
  assert.ok(detail.includes('whiteSpace:"nowrap"') && detail.includes('overflowX:"auto"'));
  assert.ok(detail.includes('tl("perf.table_unit")'));
  assert.ok(!/overflow:\s*"hidden"|textOverflow|ellipsis/.test(detail), "aucune troncature");
  assert.ok(detail.includes("r.annee===0?{background:\"#2a1c1e\"") && detail.includes("r.annee===0?{background:total?BG_AN0_TOT:BG_AN0}"), "An.0 distinct (même traitement que Performance / Flux)");
});
test("Test 14 — densité : paliers 12 → 11 → 10,5 px mesurés sur la largeur réelle ; palier 0 = densité standard de Performance/Flux ; mobile et petite largeur inchangés", () => {
  assert.match(source, /DENSITES_DETAIL_PV = \[\s*\{fs:12,\s+fsH:10\.5, padx:5, lw:200\}/);
  assert.ok(detail.includes("el.scrollWidth>el.clientWidth+1") && detail.includes("const compact = !isMobile && largeur>=700"));
  const taillesMin = [...source.slice(source.indexOf("const DENSITES_DETAIL_PV"), source.indexOf("function DetailPatrimonial(")).matchAll(/\{fs:([\d.]+),/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...taillesMin) >= 10.5, "police jamais inférieure à 10,5 px (celle des en-têtes de Performance / Flux)");
});

// ── D. Non-régression ───────────────────────────────────────────────────────────────────────────────────────────────
test("Tests 17-19 — Performance, Flux, Synthèse (Sprint 34) et Synthèse IA : structures conservées, rien du Détail Plus-value n'y est référencé", () => {
  const perf = fn("TabPerformance", "TabFlux");
  assert.ok(perf.includes('data-testid={`perf-view-${id}`}') && perf.includes('data-testid="perf-detail"') && perf.includes("perf-table-cdr"));
  const fluxD = source.indexOf("function TabFlux("); const flux = source.slice(fluxD, fluxD + 40000);
  assert.ok(flux.includes('data-testid={`flux-view-${id}`}') && flux.includes('data-testid="flux-detail"') && flux.includes("flux-table-exploitation"));
  const sr = fn("TabSyntheseResultats", "TabPlusValue");
  // ADAPTATION JUSTIFIÉE (Sprint 40) : la Synthèse est réduite à un tableau unique (plus de PaybackBlock ni de TableauEnrichissementPatrimonial) ; elle ne référence toujours rien du Détail Plus-value.
  assert.ok(sr.includes('data-testid="synthese-table"') && !/DetailPatrimonial|pv-view-/.test(sr));
  assert.equal((source.match(/<DetailPatrimonial/g) || []).length, 1);
});
test("Test 20 — moteurs et calculs inchangés : aucun fichier engine/domain/application/persistence ne référence le Sprint 35 ; plusValueTableaux / paybackCourbe / performanceSynthese non modifiés dans leurs exports", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  for (const d of ["engine", "domain", "application", "persistence"]) {
    const walk = (p) => readdirSync(p).flatMap((f) => { const q = join(p, f); return statSync(q).isDirectory() ? (f === "__tests__" ? [] : walk(q)) : q.endsWith(".js") ? [q] : []; });
    for (const f of walk(join(racine, d))) assert.doesNotMatch(readFileSync(f, "utf8"), /plusValueLignes|DetailPatrimonial|pv-view/, f);
  }
  const t = readFileSync(join(racine, "ui", "plusValueTableaux.js"), "utf8");
  assert.ok(t.includes("enp: vnr - impotRevente") && !t.includes("plusValueLignes"));
});
