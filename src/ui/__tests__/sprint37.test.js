import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";
import { baremeISRevente, impotBaremeIS, valeurOrigineImmobilisee, amortCumulesParAnnee, fiscaliteRevente } from "../../engine/impotRevente.js";
import { calculerTableauxPlusValue, IMPOT_REVENTE_NEUTRALISE } from "../plusValueTableaux.js";
import { LIGNES_PATRIMOINE, LIGNES_DETAIL_PATRIMOINE, valeursLignesPatrimoine } from "../plusValueLignes.js";
import { resoudreAnneeSelectionnee, anneesExploitation } from "../performanceSynthese.js";

// Sprint 37 — VNC, impôt de revente (barème IS de Régime fiscal), « Flux exceptionnel de revente », Synthèse Plus-value avec sélecteur d'année.
// Les montants clés sont écrits à la main (jamais calculés par la formule testée).
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const lire = (...p) => readFileSync(join(racine, ...p), "utf8");
const source = lire("Return-v3_57.jsx");
const fn = (nom, suivant) => { const d = source.indexOf(`function ${nom}(`); assert.ok(d > 0, nom); return source.slice(d, source.indexOf(`function ${suivant}(`, d)); };
const pv = fn("TabPlusValue", "TabIndicateurs");
const detail = fn("DetailPatrimonial", "TableauEnrichissementPatrimonial");
const helper = fn("construireTableauxPlusValue", "TabSyntheseResultats");
const lab = (k) => { const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]*)",\\s*en:"([^"]*)"`)); assert.ok(m, k); return { fr: m[1], en: m[2] }; };
const proche = (a, b, m = "", tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${m} : ${a} ≠ ${b}`);

const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bien = (mobilier = "8000") => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: mobilier, valeur_venale_acquisition: "205000", annee_achat: "2024", prets: [{ id: "p1", label: "Prêt 1", ...PRET }] });
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const sim = (o = {}) => ({ duree_projection: 20, loyer_initial: "1800", revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30, base_amortissable: "100000", ...o });
const AN = { loyers_hc: "12000", charges_copro: "800", assurance_pno: "150", taxe_fonciere: "900", dotation_amortissement: "5000" };
const retro = (n) => computeAllYears(bien(), Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), AN])), HYP);

// Même composition que le helper construireTableauxPlusValue (JSX) ; sa structure est verrouillée plus bas.
function fiscalise(res, b, isSim, hyp, simHyp) {
  const origine = valeurOrigineImmobilisee(b), cumul = amortCumulesParAnnee(res), bareme = baremeISRevente(hyp, isSim ? simHyp : null);
  const fisc = (r) => fiscaliteRevente(r, origine, cumul.get(r.annee), bareme);
  return { tableaux: calculerTableauxPlusValue(res, apportInvestissement(b, isSim), (r) => fisc(r).impot), fisc, vnc: new Map(res.map((r) => [r.annee, fisc(r).vnc])) };
}

// ── VNC ────────────────────────────────────────────────────────────────────────
// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — valeur d'origine immobilisée = prix d'achat (FAI) ; le mobilier, considéré comme déjà compris dans le prix FAI, n'est plus ajouté
// (avant : prix + mobilier = 208 000 sur ce jeu). Toutes les VNC / résultats exceptionnels / impôts de revente de ce fichier partent donc de 200 000 au lieu de 208 000
// (amortissements, valeurs vénales et barème inchangés). Mêmes scénarios, valeurs recalculées à la main.
test("VNC — valeur d'origine = prix d'achat FAI (ni base amortissable, ni coût total, ni mobilier ajouté)", () => {
  assert.equal(valeurOrigineImmobilisee(bien("8000")), 200000, "le mobilier (8 000) n'est plus ajouté");
  assert.equal(valeurOrigineImmobilisee(bien("")), 200000, "mobilier vide = identique");
  assert.equal(valeurOrigineImmobilisee({ prix_achat: "150 000", valeur_mobilier: "5 000" }), 150000);
  assert.equal(valeurOrigineImmobilisee(undefined), 0);
});
test("VNC — Projection : An.0 = origine ; An.1 = 200 000 − 3 466,67 ; An.2 ; An.16 (agencements arrêtés après An.15) ; valeurs écrites à la main", () => {
  const r = computeSimulation(bien(), sim(), HYP);
  const { vnc } = fiscalise(r, bien(), true, HYP, sim());
  assert.equal(vnc.get(0), 200000, "An.0 = valeur d'origine immobilisée");
  proche(vnc.get(1), 200000 - 3466.6667, "An.1");
  proche(vnc.get(2), 200000 - 6933.3333, "An.2");
  // dotation 3 466,67 pendant 15 ans = 52 000 ; An.16 : 2 133,33 (agencements terminés) → cumul 54 133,33
  proche(vnc.get(15), 200000 - 52000, "An.15");
  proche(vnc.get(16), 200000 - 54133.3333, "An.16");
  r.forEach((x) => { if (x.annee > 0) proche(vnc.get(x.annee), 200000 - x.amort_cumules, `cumul moteur An.${x.annee}`, 1e-6); });
});
test("VNC — amortissements cumulés nuls (base 0) : VNC = valeur d'origine à toutes les années ; An.0 sans amortissement même si une dotation existe", () => {
  const r = computeSimulation(bien(), sim({ base_amortissable: "0" }), HYP);
  const { vnc } = fiscalise(r, bien(), true, HYP, sim({ base_amortissable: "0" }));
  r.forEach((x) => assert.equal(vnc.get(x.annee), 200000, `An.${x.annee}`));
  assert.equal(amortCumulesParAnnee([{ annee: 0, amort_cumules: 99, dotation_amort: 99 }]).get(0), 0);
});
test("VNC — ne dépend ni de la VNR, ni de la valeur vénale, ni du revenu : même VNC quel que soit le taux de revalorisation et le loyer", () => {
  const a = fiscalise(computeSimulation(bien(), sim(), HYP), bien(), true, HYP, sim()).vnc;
  const hyp2 = { ...HYP, taux_revalorisation: 6 };
  const b = fiscalise(computeSimulation(bien(), sim({ loyer_initial: "2500" }), hyp2), bien(), true, hyp2, sim({ loyer_initial: "2500" })).vnc;
  for (const [an, v] of a) assert.equal(b.get(an), v, `An.${an}`);
});
test("VNC — Rétrospectif : mêmes données d'origine, amortissements = dotations observées cumulées (5 000 par an)", () => {
  const r = retro(4);
  const { vnc } = fiscalise(r, bien(), false, HYP);
  assert.equal(vnc.get(0), 200000);
  [1, 2, 3, 4].forEach((n) => assert.equal(vnc.get(n), 200000 - 5000 * n, `An.${n}`));
});
test("VNC — horizon respecté : une ligne par année de résultats, aucune année ajoutée (courte et longue)", () => {
  for (const d of [3, 20]) {
    const r = computeSimulation(bien(), sim({ duree_projection: d }), HYP);
    const { vnc } = fiscalise(r, bien(), true, HYP, sim({ duree_projection: d }));
    assert.deepEqual([...vnc.keys()], Array.from({ length: d + 1 }, (_, i) => i));
  }
});
test("VNC — ligne du Détail : ordre VNR, dotation, amortissements cumulés, VNC ; valeur lue (An.0 = origine)", () => {
  const i = LIGNES_DETAIL_PATRIMOINE.indexOf("vnr");
  assert.deepEqual(LIGNES_DETAIL_PATRIMOINE.slice(i, i + 4), ["vnr", "dotation", "amort-cumule", "vnc"]);
  assert.equal(LIGNES_DETAIL_PATRIMOINE.indexOf("vnc"), LIGNES_DETAIL_PATRIMOINE.indexOf("amort-cumule") + 1);
  assert.deepEqual(LIGNES_PATRIMOINE, ["vv", "prix", "pv-annuelle", "pv-cumulee", "reval", "crd", "capital", "vnr", "impot", "enp"]);
  assert.equal(valeursLignesPatrimoine({ annee: 0, crd: 0 }, null, { vnc: 200000 }).vnc, 200000);
  assert.equal(valeursLignesPatrimoine({ annee: 2, crd: 0 }, null, {}).vnc, null, "absent → tiret");
  assert.deepEqual(lab("pv.row_vnc"), { fr: "VNC (Valeur nette comptable)", en: "Net book value (NBV)" });
  assert.ok(detail.includes('tl("pv.row_vnc")') && /"vnc":\s+\{kind:/.test(detail));
});

// ── Impôt de revente ────────────────────────────────────────────────────────────
test("Barème — taux réduit jusqu'au seuil, 25 % au-delà (tranches, jamais un taux unique) ; nul si résultat ≤ 0 ; valeurs à la main", () => {
  const b = baremeISRevente(HYP, null);
  assert.deepEqual(b, { taux: 0.15, seuil: 42500 });
  assert.equal(impotBaremeIS(30000, b), 4500);
  assert.equal(impotBaremeIS(42500, b), 6375);
  assert.equal(impotBaremeIS(100000, b), 20750);   // 6 375 + 57 500 × 25 %
  assert.equal(impotBaremeIS(0, b), 0);
  assert.equal(impotBaremeIS(-5000, b), 0);
  assert.equal(impotBaremeIS(NaN, b), 0);
});
test("Barème — Projection : hypothèses de simulation prioritaires (comme computeSimulation) ; Rétrospectif : Régime fiscal seul ; seuil par défaut 42 500", () => {
  assert.deepEqual(baremeISRevente(HYP, { taux_is: "10", taux_is_seuil: "30000" }), { taux: 0.1, seuil: 30000 });
  assert.deepEqual(baremeISRevente(HYP, {}), { taux: 0.15, seuil: 42500 });
  assert.deepEqual(baremeISRevente({ taux_is: 15 }, null), { taux: 0.15, seuil: 42500 });
});
test("Barème — identique à l'IS d'exploitation des deux moteurs (non modifiés) : impôt(RCAI) = IS de la Projection, années sous et au-dessus du seuil", () => {
  for (const loyer of ["1800", "6000", "12000"]) {
    const r = computeSimulation(bien(), sim({ loyer_initial: loyer }), HYP);
    const bareme = baremeISRevente(HYP, sim());
    let franchi = false;
    r.filter((x) => x.annee > 0).forEach((x) => { proche(impotBaremeIS(x.base_taxable_is, bareme), x.is, `loyer ${loyer} An.${x.annee}`, 1e-6); if (x.base_taxable_is > 42500) franchi = true; });   // Sprint 39 : barème appliqué à la base taxable après imputation des déficits
    if (loyer === "12000") assert.ok(franchi, "le cas couvre le seuil dépassé");
  }
});
test("Fiscalité — résultat exceptionnel = valeur vénale − VNC ; impôt = barème si > 0 ; 0 sinon ; ENP = VNR − impôt (Projection)", () => {
  const r = computeSimulation(bien(), sim(), HYP);
  const { tableaux, fisc } = fiscalise(r, bien(), true, HYP, sim());
  const t0 = tableaux.find((x) => x.annee === 0);
  assert.equal(fisc(r[0]).resultatExceptionnel, 205000 - 200000, "An.0 : +5 000 (valeur vénale 205 000 − VNC 200 000)");
  proche(t0.impot_revente, 5000 * 0.15, "résultat positif An.0 → barème IS à 15 % (750 €)", 1e-6);
  const r10 = r.find((x) => x.annee === 10), t10 = tableaux.find((x) => x.annee === 10);
  const vv10 = 205000 * Math.pow(1.02, 10), vnc10 = 200000 - 34666.6667;
  proche(r10.valeur_venale, vv10, "valeur vénale An.10", 1e-4);
  proche(fisc(r10).resultatExceptionnel, vv10 - vnc10, "résultat An.10", 1e-4);
  proche(t10.impot_revente, 6375 + (vv10 - vnc10 - 42500) * 0.25, "impôt An.10 = tranche 15 % + tranche 25 %", 1e-4);
  tableaux.forEach((x, i) => { proche(x.enp, r[i].valeur_nette_revente - x.impot_revente, `ENP An.${x.annee}`, 1e-6); proche(x.vnr, r[i].valeur_nette_revente, `VNR An.${x.annee}`, 1e-6); });
});
test("Fiscalité — résultat nul ou négatif : impôt 0, sans déficit ni report (valeur vénale sous la VNC)", () => {
  const hyp = { ...HYP, taux_revalorisation: -3 };
  const r = computeSimulation(bien(), sim(), hyp);
  const { tableaux, fisc } = fiscalise(r, bien(), true, hyp, sim());
  assert.ok(fisc(r[10]).resultatExceptionnel < 0);
  tableaux.forEach((x) => assert.ok(x.impot_revente >= 0));
  assert.equal(tableaux.find((x) => x.annee === 10).impot_revente, 0);
  assert.equal(fiscaliteRevente({ annee: 1, valeur_venale: 200000 }, 200000, 0, baremeISRevente(HYP)).impot, 0, "résultat exactement nul");
});
test("Fiscalité — Rétrospectif : VNC des dotations observées, même barème (Régime fiscal)", () => {
  const r = retro(5);
  const { tableaux, fisc } = fiscalise(r, bien(), false, HYP);
  const x5 = r.find((x) => x.annee === 5);
  const res5 = x5.valeur_venale - (200000 - 25000);
  proche(fisc(x5).resultatExceptionnel, res5, "résultat An.5", 1e-6);
  proche(tableaux.find((x) => x.annee === 5).impot_revente, impotBaremeIS(res5, { taux: 0.15, seuil: 42500 }), "impôt An.5", 1e-6);
});
test("Fiscalité — appelants sans règle (Synthèse IA) : impôt neutralisé à 0 conservé ; nombre ou fonction acceptés", () => {
  const r = computeSimulation(bien(), sim(), HYP);
  assert.equal(IMPOT_REVENTE_NEUTRALISE, 0);
  calculerTableauxPlusValue(r, 1000).forEach((x) => assert.equal(x.impot_revente, 0));
  assert.equal(calculerTableauxPlusValue(r, 1000, 123)[3].impot_revente, 123);
  assert.equal(calculerTableauxPlusValue(r, 1000, () => 77)[3].impot_revente, 77);
  assert.equal(calculerTableauxPlusValue(r, 1000, () => null)[3].impot_revente, 0, "impôt indisponible → 0, jamais NaN");
  assert.match(lire("ui", "synthesePrompt.js"), /Enrichissement net patrimonial \(valeur nette de revente\)/, "Synthèse IA et son prompt non touchés");
});
test("Fiscalité — formules d'EPN inchangées : EPN = ENP + CAF cumulée − apport − capital remboursé cumulé", () => {
  const r = computeSimulation(bien(), sim(), HYP);
  fiscalise(r, bien(), true, HYP, sim()).tableaux.forEach((x) => proche(x.epn, x.enp + x.caf_cumul - x.apport_investissement - x.capital_rembourse_cumul, `EPN An.${x.annee}`, 1e-6));
});

// ── TRI et moteurs inchangés ───────────────────────────────────────────────────────
test("TRI — non modifié : detail_tri.vnc reste max(0, prix d'achat − amortissements cumulés) (le mobilier n'y entre pas) ; IS sur plus-value à 25 % inchangé", () => {
  const r = computeSimulation(bien("8000"), sim(), HYP);
  const x = r.find((y) => y.annee === 10);
  proche(x.detail_tri.vnc, 200000 - 34666.6667, "vnc du TRI");
  proche(x.detail_tri.isSurPv, Math.max(0, x.valeur_venale - x.detail_tri.vnc) * 0.25, "IS sur PV du TRI", 1e-6);
  const sans = computeSimulation(bien(""), sim(), HYP).find((y) => y.annee === 10);
  assert.equal(sans.detail_tri.vnc, x.detail_tri.vnc, "la VNC interne du TRI ne lit pas le mobilier (convention du TRI conservée, hors périmètre)");
});
test("TRI — aucun fichier de moteur modifié : computeSimulation / computeAllYears ne référencent pas le module d'impôt de revente", () => {
  for (const f of ["computeSimulation.js", "computeAllYears.js", "calcTRI.js"]) assert.ok(!/impotRevente/.test(lire("engine", f)), f);
});

// ── Libellés ───────────────────────────────────────────────────────────────────────────
test("Libellés — « Enrichissement net patrimonial (ENP) » remplacé par « Flux exceptionnel de revente » (FR/EN) ; aucun ancien libellé résiduel dans l'interface", () => {
  assert.deepEqual(lab("pv.row_enp"), { fr: "Flux exceptionnel de revente", en: "Exceptional resale flow" });
  assert.deepEqual(lab("pv.t1_total"), { fr: "Flux exceptionnel de revente", en: "Exceptional resale flow" });
  assert.equal(lab("pv.enp_stock_note").fr, "Montant net qui serait généré par la revente du bien à la date de l'année considérée. Il s'agit d'un flux potentiel de cession, et non d'un enrichissement annuel récurrent.");
  assert.match(lab("pv.kpi_enrichissement_sub").fr, /^Flux exceptionnel de revente \+ CAF cumulée/);
  assert.match(lab("pv.t2_info").fr, /Flux exceptionnel de revente \(onglet Plus-value\)/);
  assert.match(lab("pv.t1_info").fr, /^Flux exceptionnel de revente = Valeur nette de revente/);
  const code = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/Enrichissement net patrimonial|\(ENP\)|Net property equity|ENP \+|L'ENP/.test(code), "aucun ancien libellé dans les chaînes de l'interface");
  assert.ok(detail.includes('data-testid="pv-detail-note-enp"') && detail.includes('tl("pv.enp_stock_note")'));
});
test("Libellés — l'impôt n'est plus décrit comme neutralisé ; la note fiscale décrit le barème, la VNC et l'absence de déficit/report", () => {
  assert.doesNotMatch(lab("pv.t1_note").fr, /neutralisé/);
  assert.match(lab("pv.t1_note").fr, /barème IS progressif.*Régime fiscal/);
  assert.match(lab("pv.t1_note").fr, /aucune gestion de déficit, aucun report/);
  // ADAPTATION JUSTIFIÉE (Sprint 44) : la VNC part du prix d'achat FAI (le mobilier n'est plus ajouté) ; le texte d'aide suit.
  assert.match(lab("pv.warn_text_mid").fr, /prix d'achat \(FAI\) − amortissements cumulés/);
  assert.doesNotMatch(lab("pv.warn_text_mid").fr, /mobilier/);
  assert.doesNotMatch(lab("pv.warn_title").fr, /non intégrée/);
});

// ── Synthèse Plus-value ──────────────────────────────────────────────────────────────
test("Synthèse — tableau « Évolution de la valeur patrimoniale » et ses notes supprimés ; KPI, Détail et notes du Détail conservés", () => {
  const synth = pv.slice(pv.indexOf('data-testid="pv-synthese"'), pv.indexOf('vue==="detail"'));
  assert.ok(!synth.includes("<table") && !/pv-row-/.test(synth) && !synth.includes("pv.section_evolution"));
  assert.ok(!synth.includes("pv-note-enp") && !synth.includes("pv-note-impot") && !synth.includes("pv.note_vnr"));
  assert.equal((synth.match(/<KpiCard/g) || []).length, 4);
  assert.ok(pv.includes('vue==="detail"&&(<DetailPatrimonial') && detail.includes('data-testid="pv-detail-table"') && detail.includes('tl("pv.section_evolution")'));
});
test("Synthèse — sélecteur d'année : mécanisme de Performance / Flux, An.1 par défaut, An.0 exclu, KPI lus pour l'année choisie", () => {
  assert.ok(pv.includes("useState(graineExport?graineExport.anneeSel:null)") && pv.includes("resoudreAnneeSelectionnee(results, anneeSel)"));
  assert.ok(pv.includes('data-testid="pv-annee-select"') && pv.includes('tl("perf.select_annee")') && pv.includes('tl("perf.select_hint")'));
  assert.ok(pv.includes("exploit.map(o=><option"), "options = années d'exploitation uniquement");
  const synth = pv.slice(pv.indexOf('data-testid="pv-synthese"'), pv.indexOf('vue==="detail"'));
  for (const k of ["valeur_venale", "plus_value_latente", "valeur_nette_revente"]) assert.ok(synth.includes(`ligneSel.${k}`), k);
  assert.ok(!/last\./.test(synth), "plus de lecture figée sur la dernière année");
  for (const d of [1, 3, 20]) {
    const r = computeSimulation(bien(), sim({ duree_projection: d }), HYP);
    assert.equal(resoudreAnneeSelectionnee(r, null), 1, "An.1 par défaut");
    assert.equal(resoudreAnneeSelectionnee(r, 0), 1, "An.0 jamais proposée");
    assert.equal(resoudreAnneeSelectionnee(r, d), d, "dernière année sélectionnable");
    assert.equal(resoudreAnneeSelectionnee(r, d + 1), 1, "aucune année créée au-delà de l'horizon");
    assert.deepEqual(anneesExploitation(r).map((x) => x.annee), Array.from({ length: d }, (_, i) => i + 1));
  }
  assert.ok(!/setBien|setAnnees|setHypotheses|setSimHypotheses/.test(pv), "le changement d'année ne touche à aucune hypothèse");
});
test("Synthèse — l'année analysée est publiée pour l'export HTML (amorçage de la copie hors écran)", () => {
  assert.ok(pv.includes('usePublierEtatExport("plusvalue",{vue,anneeSel})') && pv.includes("graineExport.anneeSel"));
});
test("Helper unique — Plus-value et tableau EPN de l'onglet Synthèse appliquent la même règle fiscale ; les écrans reçoivent hypothèses et simHypothèses", () => {
  assert.ok(helper.includes("valeurOrigineImmobilisee(bien)") && helper.includes("amortCumulesParAnnee(results)") && helper.includes("baremeISRevente(hypotheses, isSimulation?simHypotheses:null)"));
  assert.ok(helper.includes("calculerTableauxPlusValue(results, apportInvest, (r)=>fisc(r).impot)"));
  assert.equal((source.match(/=\s*construireTableauxPlusValue\(results, bien, isSimulation, hypotheses, simHypotheses\)/g) || []).length, 2);
  assert.ok(source.includes("<TabPlusValue results={results} bien={bien} isSimulation={isSimulation} hypotheses={hypotheses} simHypotheses={simHypotheses}/>"));
  assert.ok(source.includes("<TabSyntheseResultats results={results} bien={bien} isSimulation={isSimulation} hypotheses={hypotheses} simHypotheses={simHypotheses}/>"));
});
test("Glossaire — la formule de la VNC (infobulle de la ligne) suit la convention FAI du Sprint 44 : prix d'achat (FAI) − amortissements cumulés", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 44) : plus de mobilier ajouté à la valeur d'origine immobilisée.
  assert.deepEqual(lab("gloss.vnc.formule"), { fr: "VNC = Prix d'achat (FAI) − Amortissements cumulés", en: "NBV = Purchase price (FAI) − Cumulative depreciation" });
});
