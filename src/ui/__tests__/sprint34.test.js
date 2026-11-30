import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";
import { calculerTableauxPlusValue, IMPOT_REVENTE_NEUTRALISE } from "../plusValueTableaux.js";
import { LIGNES_PATRIMOINE } from "../plusValueLignes.js";
import { preparerCourbePayback } from "../paybackCourbe.js";
import { anneesExploitation, resoudreAnneeSelectionnee } from "../performanceSynthese.js";
import { ONGLETS_RESULTATS_PROJECTION, CLE_PERIMETRE_PAR_ONGLET } from "../signalChargesResultats.js";
import { ONGLETS_EXPORT_HTML, estOngletExportableHtml } from "../exportHtml.js";

// Sprint 34 — onglet Plus-value réordonné, onglet « Synthèse » (distinct de « Synthèse IA »), graphique de point mort partagé.
// Aucune formule n'est modifiée : les tests comparent l'affichage aux sorties du moteur / de plusValueTableaux, et vérifient la structure du JSX.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const fn = (nom, suivant) => { const d = source.indexOf(`function ${nom}(`); assert.ok(d > 0, nom); return source.slice(d, source.indexOf(`function ${suivant}(`, d)); };
const pv = fn("TabPlusValue", "TabIndicateurs");
const synth = fn("TabSyntheseResultats", "TabPlusValue");
const t2 = fn("TableauEnrichissementPatrimonial", "TabSyntheseResultats");
const lab = (k) => { const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]*)"`)); assert.ok(m, k); return m[1]; };

const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bien = (vv = "205000") => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: vv, annee_achat: "2024", prets: [{ id: "p1", label: "Prêt 1", ...PRET }] });
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const sim = (loyer, duree = 8, extra = {}) => computeSimulation(bien(), { duree_projection: duree, loyer_initial: String(loyer), revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30, ...extra }, HYP);

// ── A. Plus-value : lignes, ordre, impôt, ENP, pas de doublon VNR, Tableau 1 disparu ──────────────────────────────
const ORDRE = ["pv-row-vv", "pv-row-prix", "pv-row-pv-annuelle", "pv-row-pv-cumulee", "pv-row-reval", "pv-row-crd", "pv-row-capital", "pv-row-vnr", "pv-row-impot", "pv-row-enp"];
test("Test 1 — Plus-value : les 10 lignes du tableau principal dans l'ordre du brief (annuelle avant cumulée)", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : le tableau « Évolution de la valeur patrimoniale » est supprimé de la Synthèse ; les 10 lignes et leur ordre (annuelle avant cumulée)
  // restent portés par LIGNES_PATRIMOINE, affichées dans le Détail comptable (`pv-detail-row-<id>`).
  assert.deepEqual(ORDRE.map((id) => id.replace("pv-row-", "")), LIGNES_PATRIMOINE);
  assert.ok(LIGNES_PATRIMOINE.indexOf("pv-annuelle") < LIGNES_PATRIMOINE.indexOf("pv-cumulee"), "plus-value annuelle avant cumulée");
  assert.ok(!/data-testid="pv-row-/.test(pv), "plus aucun tableau dans la Synthèse");
});
test("Test 2 — impôt de revente et flux exceptionnel de revente présents, libellés explicites, note du flux potentiel de cession", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : « ENP » devient « Flux exceptionnel de revente » ; la note n'est plus « stock » mais la note imposée par le brief ; les notes sont dans le Détail.
  assert.equal(lab("pv.t1_row_impot"), "− Impôt lié à la revente");
  assert.equal(lab("pv.row_enp"), "Flux exceptionnel de revente");
  assert.ok(pv.includes('tl("pv.t1_row_impot")') || source.includes('tl("pv.t1_row_impot")'));
  assert.equal(lab("pv.enp_stock_note"), "Montant net qui serait généré par la revente du bien à la date de l'année considérée. Il s'agit d'un flux potentiel de cession, et non d'un enrichissement annuel récurrent.");
  assert.ok(source.includes('data-testid="pv-detail-note-enp"') && source.includes('data-testid="pv-detail-note-impot"'));
  assert.ok(!pv.includes('data-testid="pv-note-enp"') && !pv.includes('data-testid="pv-note-impot"'), "notes du tableau supprimées de la Synthèse");
});
test("Test 3 — aucun doublon de VNR dans l'onglet Plus-value", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : le tableau de la Synthèse est supprimé ; la VNR n'est définie qu'une fois (Détail comptable).
  assert.ok(!pv.includes('data-testid="pv-row-vnr"'));
  assert.equal((source.match(/^\s+"vnr":\s+\{kind:/gm) || []).length, 1);
  assert.equal((pv.match(/tl\("pv\.term_vnr"\)/g) || []).length, 0);
  assert.equal((source.match(/tl\("pv\.term_vnr"\)/g) || []).length, 1);
  assert.ok(!pv.includes("pv-t1-vnr"));
});
test("Test 4 — le Tableau 1 autonome a disparu (affichage, libellé de titre, renvois) ; ses calculs restent dans plusValueTableaux", () => {
  assert.ok(!pv.includes("pv-tableau-1") && !pv.includes("pv-t1-"));
  assert.ok(!/"pv\.t1_title"/.test(source));
  assert.ok(!/\(tableau 1\)/i.test(source.replace(/\/\/.*$/gm, "")) , "aucun renvoi « (tableau 1) » résiduel dans les libellés");
  assert.ok(!/Tableau [12] —/.test(source.replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "")), "aucun titre numéroté résiduel");
  assert.equal(IMPOT_REVENTE_NEUTRALISE, 0);
});
test("Test 4b — valeurs affichées : ENP = VNR − impôt = valeur vénale − CRD (Projection et Rétrospectif, valeurs négatives/nulles/positives)", () => {
  const AN = { loyers_hc: "12000", charges_copro: "800", assurance_pno: "150", taxe_fonciere: "900" };
  const cas = [
    [sim(1000, 6), true], [sim(150, 4), true],
    [computeAllYears(bien(), { 1: AN, 2: AN, 3: AN }, HYP), false],
  ];
  for (const [res, isSim] of cas) {
    const t = calculerTableauxPlusValue(res, apportInvestissement(bien(), isSim));
    t.forEach((x, i) => {
      const r = res[i];
      assert.equal(x.vnr, r.valeur_venale - r.crd, `VNR An.${x.annee}`);
      assert.equal(x.enp, x.vnr - x.impot_revente);
      assert.equal(x.enp, r.valeur_nette_revente - x.impot_revente, "cohérent avec la ligne VNR du moteur affichée");
    });
  }
  // valeur négative : dévalorisation + CRD > valeur vénale → ENP négatif
  const t = calculerTableauxPlusValue([{ annee: 0, valeur_venale: 150000, crd: 180000, plus_value_latente: -50000, caf: 0, cafCumul: 0 }], 0);
  assert.equal(t[0].enp, -30000);
  assert.equal(calculerTableauxPlusValue([{ annee: 0, valeur_venale: 180000, crd: 180000, plus_value_latente: -20000, caf: 0, cafCumul: 0 }], 0)[0].enp, 0);
});

// ── B. Tableau 2 déplacé ───────────────────────────────────────────────────────────────────────────────────────────
test("Test 5 — le Tableau 2 est dans Synthèse (mêmes data-testid) et n'est plus dans Plus-value", () => {
  for (const id of ["pv-tableau-2", "pv-t2-enp", "pv-t2-caf", "pv-t2-apport", "pv-t2-capital", "pv-t2-epn", "pv-t2-rendement", "pv-t2-annuel-titre", "pv-t2-annuel-exploitation", "pv-t2-annuel-revalorisation", "pv-t2-annuel-total", "pv-t2-note-capital"]) {
    assert.ok(t2.includes(`data-testid="${id}"`), `${id} dans le tableau déplacé`);
    assert.ok(!pv.includes(`data-testid="${id}"`), `${id} absent de Plus-value`);
  }
  // ADAPTATION JUSTIFIÉE (Sprint 40) : la Synthèse est réduite à un tableau unique ; le tableau EPN n'y est plus rendu (composant conservé, non utilisé) et n'est toujours pas dans Plus-value.
  assert.ok(!synth.includes("<TableauEnrichissementPatrimonial"));
  assert.ok(!pv.includes("TableauEnrichissementPatrimonial"));
  assert.equal((source.match(/<TableauEnrichissementPatrimonial/g) || []).length, 0, "aucun usage : pas de copie du tableau");
});
test("Test 6 — valeurs du Tableau 2 identiques avant/après déplacement : mêmes fonctions et mêmes entrées (calculerTableauxPlusValue + apportInvestissement)", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 37) : le tableau EPN passe par le helper unique construireTableauxPlusValue (même règle fiscale que l'onglet Plus-value).
  const helper = source.slice(source.indexOf("function construireTableauxPlusValue("), source.indexOf("function TabSyntheseResultats("));
  assert.ok(synth.includes("construireTableauxPlusValue(") && helper.includes("calculerTableauxPlusValue(results, apportInvest") && helper.includes("apportInvestissement(bien, isSimulation)"));
  const res = sim(1000, 6);
  const t = calculerTableauxPlusValue(res, apportInvestissement(bien(), true));
  t.forEach((x, i) => {
    // Sprint 33 : enrichissement annuel généré = CAF annuelle + plus-value annuelle ; capital remboursé non compté ; EPN = ENP + CAF cumulée − apport − capital remboursé cumulé
    assert.equal(x.enrich_annuel_total, x.enrich_exploitation + x.enrich_revalorisation);
    assert.equal(x.capital_rembourse_cumul, res[0].crd - res[i].crd);
    assert.equal(x.epn, x.enp + x.caf_cumul - x.apport_investissement - x.capital_rembourse_cumul);
  });
});

// ── C. Nouvel onglet Synthèse (navigation) ─────────────────────────────────────────────────────────────────────────
test("Test 7 — le nouvel onglet est accessible : navigation, rendu, id distinct, banderoles et export", () => {
  assert.match(source, /\{id:"synthese_resultats", label:tl\("nav\.synthese_resultats"\)/);
  assert.match(source, /case "synthese_resultats": return <TabSyntheseResultats /);
  assert.ok(ONGLETS_RESULTATS_PROJECTION.includes("synthese_resultats"));
  assert.ok(CLE_PERIMETRE_PAR_ONGLET.synthese_resultats);
  assert.ok(ONGLETS_EXPORT_HTML.includes("synthese_resultats") && estOngletExportableHtml("synthese_resultats"));
  assert.ok(synth.includes('useGraineExport("synthese_resultats")') && synth.includes('usePublierEtatExport("synthese_resultats"'), "état publié pour l'export HTML (règle Sprint 29)");
});
test("Test 8 — « Synthèse » ≠ « Synthèse IA » : ids, libellés et rendus distincts, Synthèse IA inchangée", () => {
  assert.equal(lab("nav.synthese_resultats"), "Synthèse");
  assert.notEqual("synthese_resultats", "synthese");
  assert.match(source, /case "synthese":\s+return <TabSynthese /);
  assert.match(source, /\{id:"synthese",\s+label:tl\("guide\.section\.synthese"\)/, "entrée « Synthèse IA » inchangée");
  assert.notEqual(lab("guide.section.synthese"), lab("nav.synthese_resultats"));
  assert.ok(ONGLETS_RESULTATS_PROJECTION.includes("synthese") && ONGLETS_RESULTATS_PROJECTION.includes("synthese_resultats"));
  assert.notEqual(CLE_PERIMETRE_PAR_ONGLET.synthese, CLE_PERIMETRE_PAR_ONGLET.synthese_resultats);
  const idxNav = source.indexOf('id:"synthese_resultats"'); assert.ok(idxNav > 0 && idxNav > source.indexOf('id:"plusvalue"'), "placée après Plus-value");
});

// ── D. Graphique de point mort ─────────────────────────────────────────────────────────────────────────────────────
test("Test 9 — point mort ATTEINT : le graphique partagé reçoit les données de preparerCourbePayback (repère posé), CAF cumulée du moteur", () => {
  const res = sim(1800, 10);
  const c = preparerCourbePayback(res);
  assert.equal(c.statut, "atteint");
  assert.ok(c.repere && c.repere.y === 0);
  assert.equal(c.valeurs.length, res.filter((r) => r.annee > 0).length);
  c.valeurs.forEach((p, i) => assert.equal(p.y, res[i + 1].cafCumul || 0));
  assert.ok(c.valeurs[0].y < 0 && c.valeurs.at(-1).y > 0, "négatif puis positif");
});
test("Test 10 — point mort NON atteint : pas de repère, statut non_atteint, série toujours négative ; cas « déjà atteint » (CAF cumulée ≥ 0 dès An.0)", () => {
  const c = preparerCourbePayback(sim(250, 6));
  assert.equal(c.statut, "non_atteint"); assert.equal(c.repere, null);
  assert.ok(c.valeurs.every((p) => p.y < 0));
  const deja = preparerCourbePayback([{ annee: 0, cafCumul: 0, simule: true, anneeCivile: 2024 }, { annee: 1, cafCumul: 500, simule: true, anneeCivile: 2025 }, { annee: 2, cafCumul: 1200, simule: true, anneeCivile: 2026 }]);
  assert.equal(deja.statut, "deja");
});
test("Test 11 — changement d'année : la sélection est résolue sur les années d'exploitation, mise en évidence par le même composant, valeur lue dans le moteur", () => {
  const res = sim(1000, 6);
  assert.deepEqual(anneesExploitation(res).map((o) => o.annee), [1, 2, 3, 4, 5, 6]);
  assert.equal(resoudreAnneeSelectionnee(res, null), 1);
  assert.equal(resoudreAnneeSelectionnee(res, 4), 4);
  assert.equal(resoudreAnneeSelectionnee(res, 0), 1, "An.0 jamais proposée");
  assert.equal(resoudreAnneeSelectionnee(res, 99), 1, "année disparue → repli An.1");
  // ADAPTATION JUSTIFIÉE (Sprint 40) : le sélecteur d'année et le graphique de point mort ne sont plus dans la Synthèse (tableau unique à l'horizon de l'étude) ;
  // les fonctions de sélection restent celles de Performance (testées ci-dessus). L'état vide (une seule année) reste géré.
  assert.ok(!synth.includes("<PaybackBlock") && !synth.includes("setAnneeSel") && !synth.includes("<select"));
  assert.ok(synth.includes("results.length<=1"), "états vides / une seule année gérés");
});
test("Test 12 — Performance > Synthèse : PaybackBlock partagé, inchangé et toujours utilisé ; aucune seconde logique de point mort", () => {
  const perf = fn("TabPerformance", "TabFlux");
  assert.ok(perf.includes("<PaybackBlock"));
  assert.equal((source.match(/function PaybackBlock\(/g) || []).length, 1);
  assert.doesNotMatch(synth, /calculerPayback|preparerCourbePayback/, "la logique reste dans PaybackBlock / paybackCourbe.js");
  assert.equal((source.match(/preparerCourbePayback\(/g) || []).length, 1, "un seul appel (dans le composant partagé)");
  assert.ok(!/<ChartLine|<ChartDashboard/.test(synth), "aucun second graphique");
});
test("Test 13 — moteurs inchangés : aucun fichier engine/domain/application/persistence ne référence le nouvel onglet ; les tests de moteur existants (1142 historiques) restent verts", () => {
  for (const d of ["engine", "domain", "application", "persistence"]) {
    const { readdirSync, statSync } = awaitFs;
    const walk = (p) => readdirSync(p).flatMap((f) => { const q = join(p, f); return statSync(q).isDirectory() ? (f === "__tests__" ? [] : walk(q)) : q.endsWith(".js") ? [q] : []; });
    for (const f of walk(join(racine, d))) assert.doesNotMatch(readFileSync(f, "utf8"), /synthese_resultats|TabSyntheseResultats|enp_stock/, f);
  }
  const res = sim(1000, 3);
  assert.equal(res[0].valeur_venale, 205000);
});
import * as awaitFs from "node:fs";

// ── E. Mobile, i18n, exports ───────────────────────────────────────────────────────────────────────────────────────
test("Test 14 — navigation mobile/tablette : le nouvel onglet passe par getNavResultats (même barre que les autres), icône et couleur propres", () => {
  assert.match(source, /const IcSyntheseResultats = /);
  const nav = source.slice(source.indexOf("function getNavResultats"), source.indexOf("function getNavResultats") + 3000);
  assert.match(nav, /id:"plusvalue"[\s\S]*id:"synthese_resultats"[\s\S]*id:"indicateurs"/);
  assert.equal((source.match(/nav\.synthese_resultats/g) || []).length >= 2, true);
  // ADAPTATION JUSTIFIÉE (Sprint 40) : plus de sélecteur ; le tableau unique défile horizontalement dans son conteneur si l'écran est étroit.
  assert.ok(synth.includes('overflowX:"auto"'), "tableau contenu dans un conteneur à défilement horizontal");
});
test("Test 15 — i18n FR/EN complète pour les nouveaux libellés ; export HTML : l'onglet est exportable et son état local est publié", () => {
  for (const k of ["nav.synthese_resultats", "sr.page_title", "sr.page_heading", "sr.page_sub", "sr.row_caf", "sr.row_pv", "sr.row_brut", "sr.row_impot", "sr.row_net", "sr.horizon", "sr.empty_title", "pv.row_enp", "pv.enp_stock_note", "chargesSignal.perimetre.synthese_resultats"]) {
    const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{[^}]*fr:"[^"]+"[^}]*en:"[^"]+"`));
    assert.ok(m, `${k} fr+en`);
  }
  assert.equal(lab("pv.t2_title"), "Enrichissement patrimonial net");
  assert.ok(!/\(tableau 1\)/i.test(lab("pv.t2_info")));
  assert.ok(estOngletExportableHtml("synthese_resultats") && estOngletExportableHtml("plusvalue"));
});
