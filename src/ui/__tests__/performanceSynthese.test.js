// Sprint 28 — ADAPTATION DOCUMENTÉE : depuis le Sprint 28, resumePerformance(results) retient An.1 par défaut (année analysée) au lieu de la dernière
// année ; les tests ci-dessous du Sprint 27 vérifient la règle « valeurs = résultats du moteur de l'année retenue » en SÉLECTIONNANT explicitement la
// dernière année (second argument) — assertions inchangées. Le nouveau défaut et la sélection sont couverts par sprint28AnneeAnalysee.test.js.
// Sprint 27 — vue Synthèse de l'onglet Performance : sélection/identification pures, cohérence stricte avec les résultats du moteur, correctifs de clôture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { resumePerformance, serieCafCumulTableau } from "../performanceSynthese.js";
import { computeSimulation, computeAllYears } from "../../engine/index.js";
import { SIDEBAR_TRANSITION, sidebarTransition } from "../sidebarPreference.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const pret = { montant_emprunt: "120000", duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0.30", frais_caution: "600", frais_dossier: "400" };
const bien = { prix_achat: "150000", frais_notaire: "0", frais_agence: "0", travaux_acquisition: "0", valeur_mobilier: "0", valeur_venale_acquisition: "150000", duree_amortissement: 25, annee_achat: "2025", annee_exploitation: "2026", prets: [pret] };
const sim = (n) => ({ duree_projection: n, loyer_initial: "900", charges_mensuelles: "100", revalorisation_loyer: 3, revalorisation_charges: "2", taux_vacance: 5, travaux_annuels: "600", dotation_amort: "", taux_is: 15, taux_is_seuil: 42500,
  charges_copro_initiales: "1500", assurance_pno_initiale: "300", honoraires_gerance_initiales: "1200", gli_initiales: "400", taxe_fonciere_initiale: "600", interets_annee1: "", capital_annee1: "" });
const proj = (n) => computeSimulation(bien, sim(n), hyp);
const year = (l) => ({ loyers_hc: l, charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "", gli: "", taxe_fonciere: "500", dotation_amortissement: "0", interets_emprunt: "", adi: "", capital_rembourse_saisi: "", is: "0" });
const retro = (ks) => computeAllYears({ ...bien, frais_notaire: "8000" }, Object.fromEntries(ks.map(([k, l]) => [k, year(l)])), hyp);

test("Projection : valeurs des KPI = résultats du moteur de la dernière année d'exploitation, année civile et période identifiées", () => {
  const r = proj(5); const res = resumePerformance(r, 5); const last = r[5], prev = r[4];
  for (const k of ["ebe", "resultat_net", "caf"]) {
    assert.equal(res[k].valeur, last[k]); assert.equal(res[k].annee, 5); assert.equal(res[k].anneeCivile, last.anneeCivile);
    assert.equal(res[k].delta, last[k] - prev[k]); assert.equal(res[k].anneePrecedenteCivile, prev.anneeCivile);
  }
  assert.equal(res.nbExploitation, 5);                       // An.0 n'est PAS une année d'exploitation
  assert.equal(res.debutCivile, r[1].anneeCivile); assert.equal(res.finCivile, r[5].anneeCivile);
  assert.equal(res.an0Civile, r[0].anneeCivile); assert.equal(res.aAn0, true);
});
test("CAF cumulée : valeur = cafCumul du dernier résultat ; série = cafCumul du moteur de CHAQUE résultat, An.0 inclus (valeur de départ − apport) ; jamais reconstruite", () => {
  const r = proj(6); const res = resumePerformance(r, 6);
  assert.equal(res.cafCumul.valeur, r[6].cafCumul);
  assert.deepEqual(res.cafCumul.serie, r.map((x) => x.cafCumul));
  assert.equal(res.cafCumul.serie.length, 7);                // An.0 + 6 années
  assert.equal(res.cafCumul.serie[0], r[0].cafCumul);        // = − apport en Projection (Sprint 25)
  assert.ok(res.cafCumul.serie[0] < 0);
  const ancienne = r.filter((x) => x.annee > 0).map((_, i, a) => a.slice(0, i + 1).reduce((s, x) => s + x.caf, 0));
  assert.notDeepEqual(res.cafCumul.serie.slice(1), ancienne);  // l'ancienne reconstruction (somme des CAF d'exploitation) était incohérente avec la valeur affichée
  assert.deepEqual(serieCafCumulTableau(r), res.cafCumul.serie);
});
test("Rétrospectif : même règle, convention du mode conservée (An.0 = frais d'acquisition), années civiles et période", () => {
  const r = retro([[1, "9600"], [2, "9600"], [3, "10100"]]); const res = resumePerformance(r, 3);
  assert.equal(res.nbExploitation, 3);
  assert.equal(res.cafCumul.valeur, r[3].cafCumul);
  assert.equal(r[0].cafCumul, undefined);                    // le moteur Rétrospectif ne fournit pas cafCumul en An.0 : rien n'est inventé
  assert.deepEqual(res.cafCumul.serie, r.slice(1).map((x) => x.cafCumul));
  assert.equal(r[1].cafCumul, r[0].caf + r[1].caf);          // le cumul démarre à CAF An.0 = −(notaire + travaux + frais bancaires)
  assert.notEqual(r[1].cafCumul - r[1].caf, proj(3)[0].cafCumul);   // les deux conventions ne sont pas présentées comme identiques
  assert.equal(res.debutCivile, r[1].anneeCivile); assert.equal(res.finCivile, r[3].anneeCivile);
  assert.equal(res.ebe.valeur, r[3].ebe);
});
test("une seule année d'exploitation : KPI affichés, aucune variation, aucune courbe de tendance ; ce n'est pas « aucune donnée »", () => {
  const r = proj(1); const res = resumePerformance(r);
  assert.equal(res.nbExploitation, 1);
  assert.equal(res.ebe.valeur, r[1].ebe); assert.equal(res.ebe.delta, null); assert.equal(res.caf.delta, null);
  assert.equal(res.courbe.possible, false);
  assert.equal(res.cafCumul.valeur, r[1].cafCumul); assert.equal(res.cafCumul.serie.length, 2);
});
test("deux années et plus : variations et courbe ; la courbe exclut An.0, libellés = années civiles, valeurs directes du moteur", () => {
  const r = proj(2); const res = resumePerformance(r);
  assert.equal(res.courbe.possible, true);
  assert.deepEqual(res.courbe.labels, [String(r[1].anneeCivile), String(r[2].anneeCivile)]);
  assert.deepEqual(res.courbe.ebe, [r[1].ebe, r[2].ebe]);
  assert.deepEqual(res.courbe.resultat_net, [r[1].resultat_net, r[2].resultat_net]);
  assert.deepEqual(res.courbe.caf, [r[1].caf, r[2].caf]);
  assert.ok(!res.courbe.labels.includes(String(r[0].anneeCivile)) || r[0].anneeCivile === r[1].anneeCivile);   // An.0 jamais dans la courbe
  assert.equal(res.courbe.ebe.length, 2);
});
test("variation absente si l'année précédente est absente, non numérique ou nulle ; positive, négative, mixte et nulle", () => {
  const base = [{ annee: 0, anneeCivile: 2025, ebe: 0, resultat_net: -10, caf: -10, cafCumul: -10 }];
  const mk = (a, b) => [...base, { annee: 1, anneeCivile: 2026, ebe: a, resultat_net: a, caf: a, cafCumul: a - 10 }, { annee: 2, anneeCivile: 2027, ebe: b, resultat_net: b, caf: b, cafCumul: b }];
  assert.equal(resumePerformance(mk(1000, 1500), 2).ebe.delta, 500);
  assert.equal(resumePerformance(mk(1500, 1000), 2).ebe.delta, -500);
  assert.equal(resumePerformance(mk(-200, 300), 2).ebe.delta, 500);          // négatif → positif
  assert.equal(resumePerformance(mk(300, -200), 2).ebe.delta, -500);
  assert.equal(resumePerformance(mk(0, 300), 2).ebe.delta, null);            // année précédente nulle : pas de variation artificielle
  assert.equal(resumePerformance(mk(null, 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk("abc", 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk(undefined, 300), 2).ebe.delta, null);
  assert.equal(resumePerformance(mk(1000, 1000), 2).ebe.delta, 0);           // stable : variation 0 affichable
});
test("valeur manquante : aucune valeur inventée (valeur de CAF cumulée absente écartée, point de courbe écarté)", () => {
  const r = [{ annee: 0, anneeCivile: 2025, cafCumul: -100 }, { annee: 1, anneeCivile: 2026, ebe: 10, resultat_net: 5, caf: 8, cafCumul: undefined },
    { annee: 2, anneeCivile: 2027, ebe: 20, resultat_net: 15, caf: NaN, cafCumul: 10 }, { annee: 3, anneeCivile: 2028, ebe: 30, resultat_net: 25, caf: 28, cafCumul: 40 }];
  const res = resumePerformance(r, 3);
  assert.deepEqual(res.cafCumul.serie, [-100, 10, 40]);                   // la valeur absente est écartée, jamais remplacée
  assert.equal(resumePerformance([{ annee: 0, anneeCivile: 2025, cafCumul: -5 }, { annee: 1, anneeCivile: 2026, ebe: 1, resultat_net: 1, caf: 1 }]).cafCumul.serie, null);   // moins de deux valeurs : pas de série
  assert.deepEqual(res.courbe.labels, ["2026", "2028"]);                  // 2027 écarté (CAF non numérique), aucune série artificielle
});
test("aucune année d'exploitation / entrée vide ou invalide : pas d'erreur, aucune valeur", () => {
  for (const r of [[], undefined, null, [{ annee: 0, anneeCivile: 2025, cafCumul: -5 }]]) {
    const res = resumePerformance(r);
    assert.equal(res.nbExploitation, 0); assert.equal(res.ebe.valeur, null); assert.equal(res.courbe.possible, false);
  }
});
test("la fonction ne modifie pas les résultats du moteur et ne recalcule rien (valeurs strictement identiques)", () => {
  const r = proj(4); const copie = JSON.parse(JSON.stringify(r)); Object.freeze(r); r.forEach(Object.freeze);
  resumePerformance(r); serieCafCumulTableau(r);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), copie);
});

// ── garde-fous de structure (JSX) ───────────────────────────────────────────────────────────────
const perf = jsx.slice(jsx.indexOf("function TabPerformance("), jsx.indexOf("// ─── ONGLET FLUX DE TRÉSORERIE"));
test("TabPerformance : aucune reconstruction locale d'un cumul ; sparkline CAF cumulée via cafCumul du moteur ; deux vues dont Synthèse par défaut", () => {
  assert.doesNotMatch(perf, /\.reduce\(\(s,r\)=>s\+r\.caf/);
  assert.match(perf, /serieCafCumulTableau\(results\)/);
  assert.match(perf, /useState\(graineExport\?graineExport\.vue:"synthese"\)/);   // Sprint 29 : même défaut « synthese » ; amorçage uniquement pour la copie hors écran de l'export HTML
  assert.match(perf, /vue==="synthese"/); assert.match(perf, /vue==="detail"/);
  assert.match(perf, /aria-pressed=\{vue===id\}/);
});
test("Détail comptable : les deux tableaux, toutes les lignes et la légende sont conservés", () => {
  for (const cle of ['key:"produits"', 'key:"loyers_hc"', 'key:"charges_encaissees"', 'key:"autres_produits"', 'key:"charges_exploit"', 'key:"ebe"', 'key:"dotation_amort"', 'key:"rex"',
    'key:"interets"', 'key:"adi"', 'key:"resultat_financier"', 'key:"rcai"', 'key:"is"', 'key:"resultat_net"', 'key:"caf"', 'key:"cafCumul"', 'key:"rendement_brut"', 'key:"rendement_net"']) assert.ok(perf.includes(cle), cle);
  assert.match(perf, /perf\.section_cdr/); assert.match(perf, /perf\.section_yoy/); assert.match(perf, /perf\.legend/); assert.match(perf, /perf\.th_yoy/);
  assert.match(perf, /key:"charges_exploit", +label:tl\("perf\.short_charges"\)/);
});
test("KpiCard : propriétés optionnelles, autres usages inchangés (aucun n'utilise les nouvelles propriétés hors Performance et, depuis le Sprint 30, Flux de trésorerie)", () => {
  // Sprint 30 : l'onglet Flux de trésorerie reprend les KPI de Performance (mêmes propriétés optionnelles) — adaptation documentée ; tous les AUTRES usages restent contrôlés.
  const iFlux = jsx.indexOf("function TabFlux("), mFlux = /\n(function |const [A-Z]\w+ *=|\/\/ ─)/.exec(jsx.slice(iFlux + 10));
  const fluxSrc = jsx.slice(iFlux, iFlux + 10 + (mFlux ? mFlux.index : 0));
  assert.ok(fluxSrc.length > 1000 && fluxSrc.includes("flux-kpis"));
  const horsPerf = jsx.replace(perf, "").replace(fluxSrc, "");
  assert.doesNotMatch(horsPerf, /<KpiCard[^>]*(showTrend|trendLabel|valueSize|help=|period=)/s);
  assert.equal((fluxSrc.match(/<KpiCard /g) || []).length, 4);   // Flux : exactement les quatre KPI CAF / FTDi / Cash flow mensuel / DSCR annuel
  assert.equal((fluxSrc.match(/showTrend=\{false\}/g) || []).length, 4);   // aucune variation « vs année précédente » sur les KPI du Flux
  assert.match(jsx, /function KpiCard\(\{label, value, color, sparkValues, subLabel, showTrend=true,/);
  assert.match(perf, /showTrend=\{false\}/);                                  // la CAF cumulée n'affiche pas de variation annuelle
});
test("graphique de synthèse : ChartLine existant, alternative textuelle, aucune nouvelle dépendance ; ChartLine inchangé sans ariaLabel", () => {
  assert.match(perf, /<ChartDashboard testId="chart-ebe" title=\{tl\("perf\.chart_title"\)\}[^>]*ariaLabel=\{alt\}/);   // Sprint 28 : ChartLine remplacé par ChartDashboard dans la Synthèse (ChartLine lui-même inchangé)
  const charts = readFileSync(join(racine, "ui", "charts.jsx"), "utf8");
  assert.match(charts, /\{\.\.\.\(ariaLabel\?\{role:"img","aria-label":ariaLabel\}:\{\}\)\}/);
  const pkg = JSON.parse(readFileSync(join(racine, "..", "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), ["react", "react-dom"]);
});
test("correctif de clôture 4.3 : texte exact sur la revalorisation des charges (plus « comme les loyers »)", () => {
  assert.doesNotMatch(jsx, /Chaque poste est revalorisé chaque année comme les loyers/);
  assert.match(jsx, /Chaque poste est revalorisé chaque année selon le taux de revalorisation des charges, indépendamment de la revalorisation des loyers\. Un poste laissé vide est compté pour 0 € dans le calcul : saisissez 0 si le poste est réellement nul\./);
});
test("correctif de clôture 4.2 : transition de largeur neutralisée sous prefers-reduced-motion, rendu standard inchangé sinon", () => {
  assert.equal(sidebarTransition(false), SIDEBAR_TRANSITION);
  assert.equal(sidebarTransition(false), "width 0.18s ease");
  assert.equal(sidebarTransition(true), "none");
  assert.equal(sidebarTransition(undefined), "width 0.18s ease");
  assert.match(jsx, /\(prefers-reduced-motion: reduce\)/);
  assert.equal((jsx.match(/S\.sidebarBox\(collapsedEff,reduceMotion\)/g) || []).length, 2);
  assert.equal((jsx.match(/= useReducedMotion\(\)/g) || []).length, 2);
});
