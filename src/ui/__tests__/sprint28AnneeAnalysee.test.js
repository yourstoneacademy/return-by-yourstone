// Sprint 28 — Performance : année analysée, données du payback partagées, graphique tableau de bord, tableaux denses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { resumePerformance, resoudreAnneeSelectionnee, anneesExploitation, serieCafCumulTableau } from "../performanceSynthese.js";
import { preparerCourbePayback } from "../paybackCourbe.js";
import { calculerPayback } from "../payback.js";
import { graduations } from "../chartScale.js";
import { computeSimulation, computeAllYears } from "../../engine/index.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const src = (f) => readFileSync(join(racine, "ui", f), "utf8");
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const pret = { montant_emprunt: "120000", duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0.30", frais_caution: "600", frais_dossier: "400" };
const bien = { prix_achat: "150000", frais_notaire: "0", frais_agence: "0", travaux_acquisition: "0", valeur_mobilier: "0", valeur_venale_acquisition: "150000", duree_amortissement: 25, annee_achat: "2025", annee_exploitation: "2026", prets: [pret] };
const sim = (n, loyer = "900") => ({ duree_projection: n, loyer_initial: loyer, charges_mensuelles: "100", revalorisation_loyer: 3, revalorisation_charges: "2", taux_vacance: 5, travaux_annuels: "600", dotation_amort: "", taux_is: 15, taux_is_seuil: 42500,
  charges_copro_initiales: "1500", assurance_pno_initiale: "300", honoraires_gerance_initiales: "1200", gli_initiales: "400", taxe_fonciere_initiale: "600", interets_annee1: "", capital_annee1: "" });
const proj = (n, loyer) => computeSimulation(bien, sim(n, loyer), hyp);
const year = (l) => ({ loyers_hc: l, charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "", gli: "", taxe_fonciere: "500", dotation_amortissement: "0", interets_emprunt: "", adi: "", capital_rembourse_saisi: "", is: "0" });
const retro = (ks) => computeAllYears({ ...bien, frais_notaire: "8000" }, Object.fromEntries(ks.map(([k, l]) => [k, year(l)])), hyp);

// ── A. Sélection de l'année ─────────────────────────────────────────────────────────────────────
test("A1 : An.1 par défaut ; An.0 jamais proposée ; options = années d'exploitation du moteur", () => {
  const r = proj(20); const res = resumePerformance(r);
  assert.equal(res.anneeSelectionnee, 1);
  assert.equal(res.options.length, 20); assert.equal(res.options[0].annee, 1); assert.ok(res.options.every((o) => o.annee > 0));
  assert.deepEqual(anneesExploitation(r).map((o) => o.annee), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(res.ebe.annee, 1); assert.equal(res.ebe.valeur, r[1].ebe);
});
test("A1 : si An.1 est absente, la première année disponible ; jamais d'année inventée ; An.0 jamais retenue", () => {
  const r = proj(5).filter((x) => x.annee !== 1);
  assert.equal(resoudreAnneeSelectionnee(r, undefined), 2);
  assert.equal(resoudreAnneeSelectionnee(r, 0), 2);            // An.0 demandée : refusée
  assert.equal(resoudreAnneeSelectionnee(r, 99), 2);           // inexistante : repli
  assert.equal(resoudreAnneeSelectionnee([{ annee: 0, anneeCivile: 2025 }], 1), null);
  assert.equal(resoudreAnneeSelectionnee([], undefined), null); assert.equal(resoudreAnneeSelectionnee(null, 3), null);
});
test("A2 : les quatre valeurs = résultats du moteur de l'année choisie (toutes les années, Projection)", () => {
  const r = proj(12);
  for (let a = 1; a <= 12; a++) {
    const res = resumePerformance(r, a); const row = r[a];
    assert.equal(res.anneeSelectionnee, a);
    for (const k of ["ebe", "resultat_net", "caf"]) { assert.equal(res[k].valeur, row[k]); assert.equal(res[k].annee, a); assert.equal(res[k].anneeCivile, row.anneeCivile); }
    assert.equal(res.cafCumul.valeur, row.cafCumul);            // jamais recalculée
    assert.equal(res.cafCumul.annee, a);
  }
});
test("A2 : Rétrospectif — valeurs du moteur pour l'année choisie, convention conservée (pas de cafCumul en An.0)", () => {
  const r = retro([[1, "9600"], [2, "9600"], [3, "10100"]]);
  const res = resumePerformance(r, 2);
  assert.equal(res.ebe.valeur, r[2].ebe); assert.equal(res.cafCumul.valeur, r[2].cafCumul);
  assert.equal(r[0].cafCumul, undefined);
  assert.deepEqual(res.cafCumul.serie, [r[1].cafCumul, r[2].cafCumul]);   // jusqu'à l'année choisie, sans An.0 inventé
});
test("A2 : variation = année choisie − année d'exploitation disponible précédente ; aucune variation en An.1 ; aucune sur la CAF cumulée", () => {
  const r = proj(6);
  const r1 = resumePerformance(r, 1);
  for (const k of ["ebe", "resultat_net", "caf"]) { assert.equal(r1[k].delta, null); assert.equal(r1[k].anneePrecedenteCivile, null); }
  const r4 = resumePerformance(r, 4);
  for (const k of ["ebe", "resultat_net", "caf"]) { assert.equal(r4[k].delta, r[4][k] - r[3][k]); assert.equal(r4[k].anneePrecedenteCivile, r[3].anneeCivile); }
  assert.equal("delta" in r4.cafCumul, false);
  // année précédente « disponible » : si An.3 manque, la précédente d'An.4 est An.2
  const trou = r.filter((x) => x.annee !== 3); const rt = resumePerformance(trou, 4);
  assert.equal(rt.ebe.delta, r[4].ebe - r[2].ebe); assert.equal(rt.ebe.anneePrecedenteCivile, r[2].anneeCivile);
});
test("A2 : règles de variation du Sprint 27 conservées (précédente absente / non numérique / nulle → null)", () => {
  const base = [{ annee: 0, anneeCivile: 2025, ebe: 0, resultat_net: -10, caf: -10, cafCumul: -10 }];
  const mk = (a, b) => [...base, { annee: 1, anneeCivile: 2026, ebe: a, resultat_net: a, caf: a, cafCumul: a - 10 }, { annee: 2, anneeCivile: 2027, ebe: b, resultat_net: b, caf: b, cafCumul: b }];
  assert.equal(resumePerformance(mk(1000, 1500), 2).ebe.delta, 500);
  assert.equal(resumePerformance(mk(0, 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk(null, 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk("abc", 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk(1000, 1000), 2).ebe.delta, 0);
});
test("A3 : sparklines et durée cohérentes avec la sélection (jamais de période postérieure) ; CAF cumulée = cafCumul jusqu'à l'année choisie, An.0 inclus", () => {
  const r = proj(10); const res = resumePerformance(r, 4);
  assert.deepEqual(res.sparks.ebe, [1, 2, 3, 4].map((a) => r[a].ebe));
  assert.deepEqual(res.sparks.caf, [1, 2, 3, 4].map((a) => r[a].caf));
  assert.deepEqual(res.cafCumul.serie, [0, 1, 2, 3, 4].map((a) => r[a].cafCumul));
  assert.equal(res.nbJusquaSelection, 4); assert.equal(res.nbExploitation, 10);
  assert.equal(resumePerformance(r, 1).sparks.ebe.length, 1);                 // une seule valeur : aucune sparkline ne sera dessinée (Sparkline exige ≥ 2)
  assert.equal(resumePerformance(r, 1).cafCumul.serie.length, 2);              // An.0 + An.1
  assert.deepEqual(serieCafCumulTableau(r), r.map((x) => x.cafCumul));         // le tableau détaillé garde la série COMPLÈTE
});
test("A3 : changement d'étude — une sélection devenue invalide revient à An.1, sinon à la première année", () => {
  const long = proj(15), court = proj(3);
  assert.equal(resumePerformance(long, 12).anneeSelectionnee, 12);
  assert.equal(resumePerformance(court, 12).anneeSelectionnee, 1);             // 12 n'existe plus → An.1
  assert.equal(resumePerformance(court.filter((x) => x.annee !== 1), 12).anneeSelectionnee, 2);
  assert.match(jsx, /resoudreAnneeSelectionnee\(results, ?anneeSel\)/);        // l'écran applique la même règle (effet de repli)
});
test("A4 : la période affichée (début–fin) reste celle de TOUTES les années d'exploitation, quelle que soit l'année analysée", () => {
  const r = proj(12);
  for (const a of [1, 5, 12]) { const res = resumePerformance(r, a); assert.equal(res.debutCivile, r[1].anneeCivile); assert.equal(res.finCivile, r[12].anneeCivile); assert.equal(res.nbExploitation, 12); }
});
test("A4 : la courbe garde toute la période et indique l'index de l'année analysée", () => {
  const r = proj(8); const res = resumePerformance(r, 5);
  assert.equal(res.courbe.labels.length, 8); assert.equal(res.courbe.indexSelection, 4);
  assert.equal(res.courbe.labels[res.courbe.indexSelection], String(r[5].anneeCivile));
  assert.deepEqual(res.courbe.ebe, r.filter((x) => x.annee > 0).map((x) => x.ebe));
});
test("la sélection ne modifie pas les résultats du moteur et n'invente aucune valeur", () => {
  const r = proj(6); const copie = JSON.parse(JSON.stringify(r)); Object.freeze(r); r.forEach(Object.freeze);
  for (let a = 0; a <= 7; a++) resumePerformance(r, a);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), copie);
  const vide = resumePerformance([], 3); assert.equal(vide.anneeSelectionnee, null); assert.equal(vide.ebe.valeur, null); assert.equal(vide.options.length, 0);
});

// ── B. Payback : conservation stricte de la logique existante ───────────────────────────────────
// Copie VERBATIM de la préparation qui était écrite en ligne dans TabGraphiques (Sprint 25/27), servant de référence d'équivalence.
function referenceInline(results, locale = "fr") {
  const annees = results.filter((r) => r.annee > 0); const isSimule = annees.some((r) => r.simule);
  const labels = annees.map((r) => String(r.anneeCivile)); const cafCumulValues = annees.map((r, i) => ({ x: labels[i], y: r.cafCumul || 0 }));
  let paybackLabel = null, paybackX = null; const paybackY = 0;
  const paybackSim = isSimule ? calculerPayback(results.map((r) => r.cafCumul)) : null;
  if (paybackSim) { if (paybackSim.statut === "atteint") { paybackLabel = `M${paybackSim.mois}`; paybackX = labels[paybackSim.annee - 1]; } }
  else for (let i = 1; i < cafCumulValues.length; i++) {
    const prev = cafCumulValues[i - 1], curr = cafCumulValues[i];
    if (prev.y < 0 && curr.y >= 0) { const t = Math.abs(prev.y) / (Math.abs(prev.y) + curr.y); const xCivil = parseInt(labels[i - 1]) + (parseInt(labels[i]) - parseInt(labels[i - 1])) * t; paybackLabel = `R${xCivil.toFixed(1)}`; paybackX = labels[i]; break; }
  }
  return { cafCumulValues, paybackSim, paybackLabel, paybackX, paybackY };
}
const cas = {
  "projection payback atteint": proj(20, "900"), "projection déjà atteint": proj(10, "900").map((r) => ({ ...r, cafCumul: Math.abs(r.cafCumul) })),
  "projection non atteint": proj(5, "400"), "projection 2 ans": proj(2),
  "rétro franchissement": retro([[1, "9600"], [2, "9600"], [3, "10100"], [4, "10100"], [5, "10100"]]).map((r) => (r.annee > 0 ? { ...r, cafCumul: (r.annee - 3) * 1500 } : r)),
  "rétro sans franchissement": retro([[1, "9600"], [2, "9600"], [3, "10100"]]).map((r) => (r.annee > 0 ? { ...r, cafCumul: -5000 + r.annee * 100 } : r)),
};
test("B3 : la préparation extraite est strictement équivalente à l'ancienne préparation en ligne (6 cas : Projection atteint/déjà/non atteint, Rétrospectif avec/sans franchissement)", () => {
  for (const [nom, r] of Object.entries(cas)) {
    const ref = referenceInline(r); const nouv = preparerCourbePayback(r);
    assert.deepEqual(nouv.valeurs, ref.cafCumulValues, nom);
    assert.deepEqual(nouv.paybackSim, ref.paybackSim, nom);
    const mark = ref.paybackX === null ? null : nouv.repere && nouv.repere.x;
    assert.equal(nouv.repere ? nouv.repere.x : null, ref.paybackX, nom); assert.equal(mark, ref.paybackX, nom);
    if (nouv.repere) assert.equal(nouv.repere.y, ref.paybackY, nom);
    if (ref.paybackLabel) assert.equal(ref.paybackLabel, nouv.repere.mois !== undefined ? `M${nouv.repere.mois}` : `R${nouv.repere.xCivil.toFixed(1)}`, nom);
  }
});
test("B3 : états « atteint », « déjà atteint », « non atteint » (Projection) et absence de résumé en Rétrospectif, comme avant", () => {
  assert.equal(preparerCourbePayback(cas["projection payback atteint"]).statut, "atteint");
  assert.equal(preparerCourbePayback(cas["projection déjà atteint"]).statut, "deja");
  assert.equal(preparerCourbePayback(cas["projection non atteint"]).statut, "non_atteint");
  assert.equal(preparerCourbePayback(cas["rétro sans franchissement"]).statut, null);
  assert.equal(preparerCourbePayback(cas["rétro sans franchissement"]).repere, null);
  const a = preparerCourbePayback(cas["projection payback atteint"]);
  assert.equal(a.paybackSim.mois, calculerPayback(cas["projection payback atteint"].map((r) => r.cafCumul)).mois);   // calculerPayback réutilisé tel quel
});
test("B3 : la série tracée vient de cafCumul du moteur (années d'exploitation), aucun cumul recalculé ; différence avec An.0 documentée", () => {
  const r = proj(8); const d = preparerCourbePayback(r);
  assert.deepEqual(d.valeurs.map((p) => p.y), r.filter((x) => x.annee > 0).map((x) => x.cafCumul));
  assert.equal(d.valeurs.length, 8);                                   // An.0 non tracée…
  assert.equal(d.paybackSim && r[0].cafCumul < 0, true);               // …mais incluse dans le calcul du payback de la Projection (An.0 = − apport)
  assert.match(src("paybackCourbe.js"), /Différence documentée/);
  const code = src("paybackCourbe.js").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /reduce\(|\+=\s*r\.caf|\.caf\b/);          // aucune somme de CAF
});
test("B3 : payback.js inchangé (règles du Sprint 25 : mois d'exploitation, arrondi supérieur, déjà atteint, non atteint)", () => {
  assert.deepEqual(calculerPayback([100, 50]), { statut: "deja" });
  assert.deepEqual(calculerPayback([-100, -50]), { statut: "non_atteint" });
  const p = calculerPayback([-120, -60, 60]); assert.equal(p.statut, "atteint"); assert.equal(p.annee, 2); assert.equal(p.mois, 18);
});
test("B : TabGraphiques et la Synthèse utilisent le même bloc ; seul le graphique CAF cumulée change de rendu, les autres restent sur ChartLine", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 34) : 3 usages du bloc partagé (Graphiques, Performance, nouvel onglet Synthèse) ; avant : 2. Aucune seconde implémentation.
  // ADAPTATION JUSTIFIÉE (Sprint 40) : l'onglet Synthèse ne contient plus le graphique de point mort (tableau unique) ; il reste 2 usages du bloc partagé (Graphiques, Performance).
  assert.equal((jsx.match(/<PaybackBlock /g) || []).length, 2);
  const graph = jsx.slice(jsx.indexOf("function TabGraphiques("), jsx.indexOf("function TabGraphiques(") + 30000);
  assert.ok((graph.match(/<ChartLine/g) || []).length >= 7);           // les autres courbes : inchangées
  assert.doesNotMatch(graph, /<ChartDashboard/);                        // le rendu moderne est confiné au bloc partagé
  assert.doesNotMatch(jsx, /calculerPayback\(/);                        // plus aucun calcul de payback dans React
  const charts = src("charts.jsx"); assert.doesNotMatch(charts, /ChartDashboard/);   // ChartLine non modifié par une variante
});
test("B : ChartDashboard — alternative textuelle, repère de l'année analysée, repères de point mort, largeur mesurée, aucune dépendance ajoutée", () => {
  const c = src("chartsDashboard.jsx");
  assert.match(c, /role: "img", "aria-label": ariaLabel/); assert.match(c, /<title>\{ariaLabel\}<\/title>/);
  assert.match(c, /chart-selection-band/); assert.match(c, /chart-selection-tag/); assert.match(c, /chart-marker/); assert.match(c, /ResizeObserver/);
  assert.doesNotMatch(c.replace(/\/\/.*$/gm, ""), /from\s+["'].*\/(application|persistence|engine)/);
  const pkg = JSON.parse(readFileSync(join(racine, "..", "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), ["react", "react-dom"]); assert.equal(Object.keys(pkg.devDependencies || {}).length, 3);
});
test("B : graduations arrondies et ordonnées, zéro exact, bornes couvertes", () => {
  for (const [lo, hi] of [[0, 6400], [-96000, 4200], [-3, 7], [0, 0.4], [100, 100]]) {
    const t = graduations(lo, hi); assert.ok(t.length >= 2); assert.ok(t[0] <= lo && t[t.length - 1] >= hi - 1e-9, `${lo}..${hi}`);
    assert.deepEqual([...t].sort((a, b) => a - b), t);
    if (lo < 0 && hi > 0) assert.ok(t.includes(0));
  }
});

// ── C. Tableaux ──────────────────────────────────────────────────────────────────────────────────
const perf = jsx.slice(jsx.indexOf("function TabPerformance("), jsx.indexOf("// ─── ONGLET FLUX DE TRÉSORERIE"));
test("C4 : toutes les lignes des deux tableaux conservées, Δ YoY conservée, An.0 + toutes les années affichées (aucun filtre ajouté)", () => {
  for (const cle of ['key:"produits"', 'key:"loyers_hc"', 'key:"charges_encaissees"', 'key:"autres_produits"', 'key:"charges_exploit"', 'key:"ebe"', 'key:"dotation_amort"', 'key:"rex"', 'key:"interets"', 'key:"adi"',
    'key:"resultat_financier"', 'key:"rcai"', 'key:"is"', 'key:"resultat_net"', 'key:"caf"', 'key:"cafCumul"', 'key:"rendement_brut"', 'key:"rendement_net"', 'key:"produits"', 'key:"charges_exploit"']) assert.ok(perf.includes(cle), cle);
  assert.match(perf, /\{annees\.map\(r=><th key=\{r\.annee\}/); assert.match(perf, /perf\.th_yoy/); assert.match(perf, /annees\.filter\(r=>r\.annee>1\)/);
  assert.equal((perf.match(/const annees=results\.filter\(r=>r\.annee>=0\)/g) || []).length, 1);
});
test("C2 : présentation dense — chiffres tabulaires, alignement à droite, colonne des libellés fixe, An.0 distinct ; format des montants = fmt.eur sans le seul symbole €", () => {
  assert.match(perf, /fontVariantNumeric:"tabular-nums"/); assert.match(perf, /position:"sticky", left:0/); assert.match(perf, /BG_AN0/); assert.match(perf, /perf-table-unite/);
  assert.match(jsx, /const eurSansSymbole = \(v\)=>fmt\.eur\(v\)\.replace\(/);
  const fmtEur = (v) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
  const sans = (v) => fmtEur(v).replace(/[\u00A0\u202F ]?€/g, "");
  for (const v of [0, 7, -7, 1234, -1234, 98765.6, -1234567.4, 12.5, -0.4]) {
    const norm = (x) => x.replace(/[\u00A0\u202F\s]/g, "").replace(/−/g, "-");
    assert.equal(norm(sans(v)), norm(fmtEur(v)).replace("€", ""), String(v));          // mêmes chiffres, même arrondi, même signe
    assert.ok(!sans(v).includes("€"));
  }
});
test("garde-fous React : aucun cumul ni formule financière ajoutés dans TabPerformance / PaybackBlock", () => {
  const bloc = jsx.slice(jsx.indexOf("function PaybackBlock("), jsx.indexOf("function TabGraphiques("));
  for (const code of [perf, bloc]) { assert.doesNotMatch(code, /\.reduce\(\(s,r\)=>s\+r\.caf/); assert.doesNotMatch(code, /cafCumul\s*[+\-]=/); }
  assert.match(perf, /serieCafCumulTableau\(results\)/);
  assert.match(perf, /data-testid="perf-annee-select"/); assert.match(perf, /perf\.select_annee/);
});
test("i18n : les nouvelles clés existent en français et en anglais", () => {
  for (const k of ["perf.select_annee", "perf.select_hint", "perf.chart_subtitle", "graph.alt_c3_suffix", "perf.table_unit"]) {
    const m = jsx.match(new RegExp(`"${k.replace(".", "\\.")}":\\s*\\{ fr:"([^"]+)", en:"([^"]+)"`)); assert.ok(m && m[1] && m[2], k);
  }
});
